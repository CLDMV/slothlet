/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/run-exact-key-deny.test.vitest.mjs
 *	@Date: 2026-12-22T04:33:21-08:00 (1797942801)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T19:36:02-08:00 (1798256162)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A deny on the exact path of an object a full run stored covers the object's members, as a rule on `path.**`
 * does, with and without a tree of the run's own (#1807).
 *
 * Fixture: `api_tests/api_test_run_exact_key_deny`.
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_exact_key_deny");
const BASE = path.join(FIXTURE, "api");
const EXT = path.join(FIXTURE, "mods", "ext");
const ANSWER_TWIN = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_getter_answer_twin");
const DATA_TWIN = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_getter_data_twin");

const CONFIGS = [];
for (const tree of [false, true]) {
	for (const [mode, runtime] of [
		["eager", "async"],
		["lazy", "async"],
		["eager", "live"],
		["lazy", "live"]
	]) {
		CONFIGS.push({ mode, runtime, tree });
	}
}

describe.each(CONFIGS)("a deny on the exact path of an object a run stored — $mode / $runtime / tree $tree", ({ mode, runtime, tree }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the fixture with one deny for the caller `other`, and run a callback in a full run.
	 * @param {string|null} target - The target the deny is for, or null for no rule.
	 * @param {Function} body - The callback, given the run's view.
	 * @returns {Promise<*>} The callback's answer.
	 */
	async function inRun(target, body) {
		const rules = target === null ? [] : [{ caller: "other.**", target, effect: "deny" }];
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			scope: { isolation: "full" },
			permissions: { mode: "on", policy: "allow", rules }
		});
		await api.other.read("mod.ready");
		return api.slothlet.context.run.self({}, async (view) => {
			if (tree) await api.slothlet.api.add("ext1", EXT);
			return body(view);
		});
	}

	it("the exact path denies a read of a member of the object", async () => {
		const seen = await inRun("mod.secret", async (view) => {
			view.mod.secret = { k: 1 };
			return view.other.read("mod.secret.k");
		});
		expect(seen).toBe("PERMISSION_DENIED");
	});

	it("a rule on the path and everything below it denies the same read", async () => {
		const seen = await inRun("mod.secret.**", async (view) => {
			view.mod.secret = { k: 1 };
			return view.other.read("mod.secret.k");
		});
		expect(seen).toBe("PERMISSION_DENIED");
	});

	it("an object stored at another path is not denied", async () => {
		const seen = await inRun("mod.secret", async (view) => {
			view.mod.secret = { k: 1 };
			view.mod.open = { k: 2 };
			return view.other.read("mod.open.k");
		});
		expect(seen).toBe(2);
	});

	it("a deny on the module's own path answers in a run as it does outside one", async () => {
		const inside = await inRun("mod", async (view) => {
			view.mod.secret = { k: 1, deep: { x: 1 } };
			return [await view.other.read("mod.secret.k"), await view.other.read("mod.secret.deep.x")];
		});
		await api.slothlet.shutdown();
		const rules = [{ caller: "other.**", target: "mod", effect: "deny" }];
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules } });
		await api.other.read("mod.ready");
		api.mod.secret = { k: 1, deep: { x: 1 } };
		const outside = [await api.other.read("mod.secret.k"), await api.other.read("mod.secret.deep.x")];
		expect(inside).toEqual(outside);
	});

	it("with no rule the member reads", async () => {
		const seen = await inRun(null, async (view) => {
			view.mod.secret = { k: 1 };
			return view.other.read("mod.secret.k");
		});
		expect(seen).toBe(1);
	});

	it("an object the host assigned outside a run is denied by the exact path as before", async () => {
		const rules = [{ caller: "other.**", target: "mod.secret", effect: "deny" }];
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules } });
		await api.other.read("mod.ready");
		api.mod.secret = { k: 1 };
		expect(await api.other.read("mod.secret.k")).toBe("PERMISSION_DENIED");
	});

	/**
	 * What the caller `other` makes of the stored object under each path: reads at every depth, listings and JSON. Members
	 * come in the order the object lists them, which differs between a run's copy and the host's, so each answer is put in
	 * one order.
	 * @param {object} reader - The api, or the run's view, whose `other` is asked.
	 * @returns {Promise<object>} The answers by name.
	 */
	async function observe(reader) {
		const answers = {};
		for (const at of ["mod.secret.k", "mod.secret.deep.x", "mod.secret.deep.z.y"]) answers[`read ${at}`] = await reader.other.read(at);
		for (const at of ["mod.secret", "mod.secret.deep", "mod.secret.deep.z"]) {
			const names = await reader.other.list(at);
			answers[`list ${at}`] = Array.isArray(names) ? [...names].sort() : names;
			const text = await reader.other.json(at);
			answers[`json ${at}`] = text.startsWith("{") ? JSON.parse(text) : text;
		}
		return answers;
	}

	/**
	 * The same observations of the same object assigned by the host outside a run, under the same rule.
	 * @param {string} target - The target the deny is for.
	 * @returns {Promise<object>} The answers by name.
	 */
	async function outside(target) {
		await api.slothlet.shutdown();
		const rules = [{ caller: "other.**", target, effect: "deny" }];
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules } });
		await api.other.read("mod.ready");
		api.mod.secret = { k: 1, deep: { x: 1, z: { y: 2 } } };
		return { seen: await observe(api), wrote: await api.other.write("mod.secret.k", 9) };
	}

	describe.each(["mod.secret", "mod.secret.deep", "mod.secret.deep.z", "mod.secret.k", "mod"])("a deny on exactly %s", (target) => {
		it("answers in a run at every depth, in listings and in JSON as it does outside one", async () => {
			const inside = await inRun(target, async (view) => {
				view.mod.secret = { k: 1, deep: { x: 1, z: { y: 2 } } };
				return { seen: await observe(view), wrote: await view.other.write("mod.secret.k", 9) };
			});
			const twin = await outside(target);
			expect(inside.seen).toEqual(twin.seen);
			// A write to a member the rule names itself is refused as it is outside a run.
			if (target === "mod.secret.k") expect(inside.wrote).toEqual(twin.wrote);
		});
	});

	/**
	 * What the caller `other` makes of writes into the stored object: assigning, defining and deleting at every depth, and
	 * the object after them.
	 * @param {object} actor - The api, or the run's view, whose `other` writes.
	 * @returns {Promise<object>} The answers by name.
	 */
	async function writes(actor) {
		const answers = {};
		answers["write k"] = await actor.other.write("mod.secret.k", 9);
		answers["write deep.x"] = await actor.other.write("mod.secret.deep.x", 9);
		answers["write deep.z.y"] = await actor.other.write("mod.secret.deep.z.y", 9);
		answers["write new n"] = await actor.other.write("mod.secret.n", 9);
		answers["define deep.q"] = await actor.other.define("mod.secret.deep.q", 9);
		answers["delete deep.x"] = await actor.other.remove("mod.secret.deep.x");
		// Members come in the order the object lists them, which differs between a run's copy and the host's: put in one order.
		answers.after = JSON.stringify(JSON.parse(JSON.stringify(actor.mod.secret)), (key, held) =>
			held !== null && typeof held === "object" && !Array.isArray(held)
				? Object.fromEntries(Object.entries(held).sort(([first], [second]) => (first < second ? -1 : 1)))
				: held
		);
		return answers;
	}

	/**
	 * The same writes to the same object assigned by the host outside a run, under the same rule.
	 * @param {string} target - The target the deny is for.
	 * @returns {Promise<object>} The answers by name.
	 */
	async function writesOutside(target) {
		await api.slothlet.shutdown();
		const rules = [{ caller: "other.**", target, effect: "deny" }];
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules } });
		await api.other.read("mod.ready");
		api.mod.secret = { k: 1, deep: { x: 1, z: { y: 2 } } };
		return writes(api);
	}

	describe.each(["mod.secret", "mod.secret.deep", "mod.secret.deep.z", "mod.secret.k", "mod", "mod.secret.**"])(
		"a deny on %s",
		(target) => {
			it("refuses and allows writes, defines and deletes in a run as it does outside one", async () => {
				const inside = await inRun(target, async (view) => {
					view.mod.secret = { k: 1, deep: { x: 1, z: { y: 2 } } };
					return writes(view);
				});
				expect(inside).toEqual(await writesOutside(target));
			});
		}
	);

	it("an exact deny on the object refuses every write below it", async () => {
		const seen = await inRun("mod.secret", async (view) => {
			view.mod.secret = { k: 1, deep: { x: 1, z: { y: 2 } } };
			return writes(view);
		});
		expect(seen["write k"]).toBe("PERMISSION_DENIED");
		expect(seen["write deep.x"]).toBe("PERMISSION_DENIED");
		expect(seen["write deep.z.y"]).toBe("PERMISSION_DENIED");
		expect(seen["define deep.q"]).toBe("PERMISSION_DENIED");
		expect(seen["delete deep.x"]).toBe("PERMISSION_DENIED");
	});

	it("an exact deny on a function does not cover what a member of the function holds", async () => {
		const inside = await inRun("mod.fn", async (view) => {
			view.mod.fn = function () {};
			view.mod.fn.obj = { k: 1 };
			return [await view.other.read("mod.fn.obj.k"), await view.other.list("mod.fn.obj")];
		});
		await api.slothlet.shutdown();
		const rules = [{ caller: "other.**", target: "mod.fn", effect: "deny" }];
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules } });
		await api.other.read("mod.ready");
		api.mod.fn = function () {};
		api.mod.fn.obj = { k: 1 };
		const outside = [await api.other.read("mod.fn.obj.k"), await api.other.list("mod.fn.obj")];
		expect(inside).toEqual(outside);
		expect(inside).toEqual([1, ["k"]]);
	});

	/**
	 * What the caller `other` makes of an object held by a function the stored object carries: reads, listing, and the
	 * writes and defines into it.
	 * @param {object} reader - The api, or a run's view, whose `other` is asked.
	 * @param {string} at - The path of the object.
	 * @returns {Promise<object>} The answers by name.
	 */
	async function asked(reader, at) {
		return {
			read: await reader.other.read(`${at}.k`),
			list: await reader.other.list(at),
			write: await reader.other.write(`${at}.k`, 9),
			define: await reader.other.define(`${at}.q`, 9)
		};
	}

	/**
	 * The same setup, made by the host outside a run, under the same rule.
	 * @param {string} target - The target the deny is for.
	 * @param {Function} setup - Stores the object, given the api or a run's view.
	 * @param {string} at - The path of the object asked about.
	 * @returns {Promise<object>} The answers by name.
	 */
	async function askedOutside(target, setup, at) {
		await api.slothlet.shutdown();
		const rules = [{ caller: "other.**", target, effect: "deny" }];
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules } });
		await api.other.read("mod.ready");
		setup(api);
		return asked(api, at);
	}

	const FUNCTION_SHAPES = {
		"a function written into a stored object, with an object set on it": [
			"mod.box.fn",
			"mod.box.fn.obj",
			(v) => {
				v.mod.box = { fn: function () {} };
				v.mod.box.fn.obj = { k: 1 };
			}
		],
		"a function built inline with its object": [
			"mod.box.fn",
			"mod.box.fn.obj",
			(v) => {
				v.mod.box = { fn: Object.assign(function () {}, { obj: { k: 1 } }) };
			}
		],
		"a function prebuilt with its object": [
			"mod.box.fn",
			"mod.box.fn.obj",
			(v) => {
				const fn = function () {};
				fn.obj = { k: 1 };
				v.mod.box = { fn };
			}
		],
		"a function two levels deep": [
			"mod.box.a.fn",
			"mod.box.a.fn.obj",
			(v) => {
				v.mod.box = { a: { fn: function () {} } };
				v.mod.box.a.fn.obj = { k: 1 };
			}
		]
	};

	describe.each(Object.entries(FUNCTION_SHAPES))("%s", (_name, [target, at, setup]) => {
		it("an exact deny on the function answers in a run as it does outside one", async () => {
			const inside = await inRun(target, async (view) => {
				setup(view);
				return asked(view, at);
			});
			expect(inside.read).toBe(1);
			expect(inside.list).toEqual(["k"]);
			expect(inside).toEqual(await askedOutside(target, setup, at));
		});

		it("an inner run reading what the outer run stored answers as it does outside a run", async () => {
			const inside = await inRun(target, async (view) => {
				setup(view);
				return api.slothlet.context.run.self({}, async (inner) => asked(inner, at));
			});
			expect(inside.read).toBe(1);
			expect(inside.list).toEqual(["k"]);
			expect(inside).toEqual(await askedOutside(target, setup, at));
		});
	});

	it("an inner run under an exact deny on the object the outer run stored answers as it does outside a run", async () => {
		const setup = (v) => {
			v.mod.secret = { k: 1 };
		};
		const inside = await inRun("mod.secret", async (view) => {
			setup(view);
			return api.slothlet.context.run.self({}, async (inner) => asked(inner, "mod.secret"));
		});
		expect(inside.read).toBe("PERMISSION_DENIED");
		expect(inside).toEqual(await askedOutside("mod.secret", setup, "mod.secret"));
	});

	it("an exact deny on the object denies the members below it at every depth", async () => {
		const seen = await inRun("mod.secret", async (view) => {
			view.mod.secret = { k: 1, deep: { x: 1, z: { y: 2 } } };
			return [await view.other.read("mod.secret.deep.x"), await view.other.read("mod.secret.deep.z.y")];
		});
		expect(seen).toEqual(["PERMISSION_DENIED", "PERMISSION_DENIED"]);
	});

	it("an exact deny on a member of the object denies what that member holds and not its siblings", async () => {
		const seen = await inRun("mod.secret.deep", async (view) => {
			view.mod.secret = { k: 1, deep: { x: 1, z: { y: 2 } } };
			return [
				await view.other.read("mod.secret.deep.x"),
				await view.other.read("mod.secret.deep.z.y"),
				await view.other.read("mod.secret.k")
			];
		});
		expect(seen).toEqual(["PERMISSION_DENIED", "PERMISSION_DENIED", 1]);
	});

	it("an exact deny on the module's path reads and lists the stored object as it does outside a run", async () => {
		const seen = await inRun("mod", async (view) => {
			view.mod.secret = { k: 1, deep: { x: 1 } };
			return [await view.other.read("mod.secret.k"), await view.other.read("mod.secret.deep.x"), await view.other.list("mod.secret")];
		});
		expect(seen).toEqual([1, 1, ["k", "deep"]]);
	});

	/**
	 * Load the getter-answer twin's fixture with no rules, the getter's answer left to the module to keep and change.
	 * @param {{mode: string, runtime: string}} setup - The mode and runtime of the row.
	 * @returns {Promise<object>} The composed api.
	 */
	async function loadAnswerTwin({ mode, runtime }) {
		const api = await slothlet({ base: path.join(ANSWER_TWIN, "base"), mode, runtime, silent: true });
		await api.slothlet.api.add("ns", path.join(ANSWER_TWIN, "ns"), { id: "ns" });
		await api.slothlet.api.add("user", path.join(ANSWER_TWIN, "user"), { id: "user" });
		await api.user.reset();
		return api;
	}

	it("an exact deny on a getter's path stops covering what it answered once the getter answers a primitive", async () => {
		api = await loadAnswerTwin({ mode, runtime });
		expect(await api.user.keepSwing()).toBe("value");
		expect(await api.user.swingToPrimitive()).toBe("text");
		api.slothlet.permissions.rules.add({ caller: "user.**", target: "ns.swing", effect: "deny" });
		// The object the module kept is no longer what the path holds: the read through it is no longer denied.
		expect(await api.user.readKept()).toEqual({ value: "value" });
	});

	/**
	 * Load the getter-data twin's fixture under one deny for `user`.
	 * @param {{mode: string, runtime: string}} setup - The mode and runtime of the row.
	 * @param {string} target - The path the deny is for.
	 * @returns {Promise<object>} The composed api.
	 */
	async function loadDataTwin({ mode, runtime }, target) {
		const api = await slothlet({
			base: path.join(DATA_TWIN, "base"),
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "user.**", target, effect: "deny" }] }
		});
		await api.slothlet.api.add("ns", path.join(DATA_TWIN, "ns"), { id: "ns" });
		await api.slothlet.api.add("user", path.join(DATA_TWIN, "user"), { id: "user" });
		return api;
	}

	it("an exact deny on a nested object below a data member does not cover what the data holds", async () => {
		api = await loadDataTwin({ mode, runtime }, "ns.dProxy.inner");
		const seen = await api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.user.probe("Proxy", "d") });
		// A data member that is terminal data holds no members the rule at an inner path covers, in a run as outside one.
		expect(seen.readInnerT).toEqual({ value: "deep" });
	});
});
