/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/run-exact-key-deny.test.vitest.mjs
 *	@Date: 2026-12-22T04:33:21-08:00 (1797942801)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:46:44-08:00 (1798825604)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A deny on the exact path of an object a full run stored covers the object's members, as a rule on `path.**`
 * does, with and without a tree of the run's own (#1807).
 *
 * Fixture: `api_tests/api_test_run_exact_key_deny`, and `api_tests/api_test_run_exact_key_deny_deep` for the files
 * below the api root.
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_exact_key_deny");
const BASE = path.join(FIXTURE, "api");
const EXT = path.join(FIXTURE, "mods", "ext");
const HOLDER = path.join(FIXTURE, "mods", "holder");
const ANSWER_TWIN = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_getter_answer_twin");
const DATA_TWIN = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_getter_data_twin");
const DEEP = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_run_exact_key_deny_deep");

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

	it("an exact deny on a plain object in a module's Proxy covers what the object holds", async () => {
		api = await loadDataTwin({ mode, runtime }, "ns.dProxy.inner");
		const seen = await api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.user.probe("Proxy", "d") });
		// The object in the Proxy is covered as the same object in a plain object or on a function is, in a run as outside one.
		expect(seen.readInnerT).toEqual({ error: "PERMISSION_DENIED" });
	});
});

const KEPT_VALUE = () => ({ k: 1, deep: { x: 1 } });

/** How the object a module keeps gets its holder, and how the holder is then taken off the api. */
const HOLDERS = {
	"a folder of an added module, deleted": ["ex", (root) => delete root.ex],
	"a file of an added module, deleted": ["ex.ext2", (root) => delete root.ex],
	"a folder of an added module, removed by id": ["ex", (_root, api) => api.slothlet.api.remove("holder")],
	"a folder of an added module, removed by path": ["ex", (_root, api) => api.slothlet.api.remove("ex")],
	"a file of an added module, removed by path": ["ex.ext2", (_root, api) => api.slothlet.api.remove("ex")],
	"a base folder, deleted": ["mod", (root) => delete root.mod, "mod.box"],
	"a base folder, removed by path": ["mod", (_root, api) => api.slothlet.api.remove("mod"), "mod.box"]
};

/** Where the store, the removal and the reads are made. */
const PLACES = ["outside a run", "read in a run", "wholly in a run"];

describe.each([
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
])("a kept object whose holder is gone — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Load the fixture under one deny for the caller `other`, with the holder module added and every file loaded.
	 * @param {string|null} target - The target the deny is for, or null for no rule.
	 * @returns {Promise<void>}
	 */
	async function load(target) {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		const rules = target === null ? [] : [{ caller: "other.**", target, effect: "deny" }];
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			scope: { isolation: "full" },
			permissions: { mode: "on", policy: "allow", rules }
		});
		await api.slothlet.api.add("ex", HOLDER, { id: "holder" });
		await api.ex.ext2.hi();
		await api.mod.ready();
		await api.data.ready();
		await api.other.read("mod.ready");
	}

	/**
	 * What `other` makes of the object it keeps.
	 * @param {object} reader - The api, or a run's view, whose `other` is asked.
	 * @param {string} below - The object below the kept one that is asked too.
	 * @returns {Promise<object>} The answers by name.
	 */
	async function askKept(reader, below = "deep") {
		return {
			read: await reader.other.keptRead("k"),
			deeper: await reader.other.keptRead(`${below}.x`),
			list: await reader.other.keptList(),
			write: await reader.other.keptWrite("k", 2),
			writeDeeper: await reader.other.keptWrite(`${below}.x`, 2),
			after: await reader.other.keptRead("k")
		};
	}

	/**
	 * Store an object, have `other` keep it, take its holder off the api and ask about the kept object.
	 * @param {string|null} target - The target the deny is for, or null for no rule.
	 * @param {string} name - The holder, a key of {@link HOLDERS}.
	 * @param {string} place - One of {@link PLACES}.
	 * @returns {Promise<object>} The answers by name.
	 */
	async function scenario(target, name, place) {
		const [, take, at = "ex.ext2.box"] = HOLDERS[name];
		await load(target);
		const act = async (root) => {
			const parts = at.split(".");
			const last = parts.pop();
			let holder = root;
			for (const part of parts) holder = holder[part];
			holder[last] = KEPT_VALUE();
			await root.other.keep(at);
			await take(root, api);
		};
		if (place === "wholly in a run") {
			return api.slothlet.context.run.self({}, async (view) => {
				await act(view);
				return askKept(view);
			});
		}
		await act(api);
		if (place === "read in a run") return api.slothlet.context.run.self({}, async (view) => askKept(view));
		return askKept(api);
	}

	describe.each(Object.keys(HOLDERS))("%s", (name) => {
		it.each(PLACES)("an exact deny on its path does not cover the kept object, %s", async (place) => {
			const [target] = HOLDERS[name];
			const denied = await scenario(target, name, place);
			expect(denied).toEqual(await scenario(null, name, place));
		});
	});

	/** How the function the host stored gets its holder taken off the api. */
	const FUNCTION_HOLDERS = {
		"a folder of an added module, deleted": (root) => delete root.ex,
		"a file of an added module, deleted": (root) => delete root.ex.ext2,
		"the function itself, deleted": (root) => delete root.ex.ext2.f,
		"a folder of an added module, removed by path": (_root, api) => api.slothlet.api.remove("ex")
	};

	/**
	 * What `other` makes of the object a function it kept holds: reads, the listing, a write, a new member and a delete.
	 * @param {object} reader - The api, or a run's view, whose `other` is asked.
	 * @returns {Promise<object>} The answers by name.
	 */
	async function observeKept(reader) {
		return {
			read: await reader.other.keptRead("k"),
			list: await reader.other.keptList(),
			write: await reader.other.keptWrite("k", 2),
			newMember: await reader.other.keptWrite("n", 9),
			remove: await reader.other.keptRemove("deep.x"),
			after: await reader.other.keptRead("k")
		};
	}

	/**
	 * Store a function with an object on it, have `other` keep the object, take the holder off the api and ask about the
	 * kept object, before the take as after it.
	 * @param {string|null} target - The target the deny is for, or null for no rule.
	 * @param {Function} take - How the holder is taken off, given the api root and the api.
	 * @param {string} place - One of {@link PLACES}.
	 * @returns {Promise<object>} The answers before the take and after it.
	 */
	async function functionScenario(target, take, place) {
		await load(target);
		const act = async (root) => {
			const f = function () {
				return 1;
			};
			f.box = KEPT_VALUE();
			root.ex.ext2.f = f;
			await root.other.keep("ex.ext2.f.box");
			return { before: await observeKept(root) };
		};
		const run = async (body) => {
			if (place === "wholly in a run") {
				return api.slothlet.context.run.self({}, async (view) => {
					const kept = await body(view);
					await take(view, api);
					return { ...kept, after: await observeKept(view) };
				});
			}
			const kept = await body(api);
			await take(api, api);
			if (place === "read in a run")
				return api.slothlet.context.run.self({}, async (view) => ({ ...kept, after: await observeKept(view) }));
			return { ...kept, after: await observeKept(api) };
		};
		return run(act);
	}

	describe.each(Object.keys(FUNCTION_HOLDERS))("a kept object a function holds, %s", (name) => {
		it.each(PLACES)("an exact deny on the function's path answers as with no rule, %s", async (place) => {
			const denied = await functionScenario("ex.ext2.f", FUNCTION_HOLDERS[name], place);
			expect(denied).toEqual(await functionScenario(null, FUNCTION_HOLDERS[name], place));
		});
	});

	/**
	 * Store a plain object with an object on it where the function stood, have `other` keep the object and ask about the
	 * kept object, before the take as after it. An exact deny on the object's own path covers what is kept from inside it
	 * before and after, where the deny on a function's path covers neither.
	 * @param {Function} take - How the holder is taken off, given the api root and the api.
	 * @param {string} place - One of {@link PLACES}.
	 * @returns {Promise<object>} The answers before the take and after it.
	 */
	async function objectScenario(take, place) {
		await load("ex.ext2.o");
		const act = async (root) => {
			const o = {};
			o.box = KEPT_VALUE();
			root.ex.ext2.o = o;
			await root.other.keep("ex.ext2.o.box");
			return { before: await observeKept(root) };
		};
		const run = async (body) => {
			if (place === "wholly in a run") {
				return api.slothlet.context.run.self({}, async (view) => {
					const kept = await body(view);
					await take(view, api);
					return { ...kept, after: await observeKept(view) };
				});
			}
			const kept = await body(api);
			await take(api, api);
			if (place === "read in a run")
				return api.slothlet.context.run.self({}, async (view) => ({ ...kept, after: await observeKept(view) }));
			return { ...kept, after: await observeKept(api) };
		};
		return run(act);
	}

	const REFUSED = {
		read: "PERMISSION_DENIED",
		list: [],
		write: "PERMISSION_DENIED",
		newMember: "PERMISSION_DENIED",
		remove: "PERMISSION_DENIED",
		after: "PERMISSION_DENIED"
	};

	it.each(["outside a run", "read in a run"])(
		"a plain object where the function stood keeps the deny covering what is kept from inside it, %s",
		async (place) => {
			const seen = await objectScenario((root) => delete root.ex.ext2.o, place);
			expect(seen.before).toEqual(REFUSED);
			expect(seen.after).toEqual(REFUSED);
		}
	);

	it("an exact deny on a file whose export has the file's own name does not cover what was stored in the export", async () => {
		const run = async (target) => {
			await load(target);
			api.same.config.extra = KEPT_VALUE();
			await api.other.keep("same.config.extra");
			delete api.same;
			return askKept(api);
		};
		expect(await run("same")).toEqual(await run(null));
	});

	/** How a file below the api root stands on it and is taken off: the base's folder, the added module, the export's path, the take. */
	const DEEP_SHAPES = {
		"a subfolder's own module, deleted": ["base1", null, "a.b", (root) => delete root.a],
		"a file whose export has the file's own name, deleted": ["base2", null, "a.b", (root) => delete root.a],
		"a named export below a file, deleted": ["base2", null, "a.c.b", (root) => delete root.a],
		"a named export on an added module, removed": ["base2", "mounted", "deep.c.b", (_root, api) => api.slothlet.api.remove("deep")]
	};

	/**
	 * Load a nested-file base under one deny for the caller `other`, adding its mounted module when it has one.
	 * @param {string} dir - The base's folder under the deep fixture.
	 * @param {string|null} mount - The folder of the module to add, or null for none.
	 * @param {string|null} target - The target the deny is for, or null for no rule.
	 * @returns {Promise<void>}
	 */
	async function loadDeep(dir, mount, target) {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		const rules = target === null ? [] : [{ caller: "other.**", target, effect: "deny" }];
		api = await slothlet({
			base: path.join(DEEP, dir, "api"),
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules }
		});
		if (mount !== null) await api.slothlet.api.add("deep", path.join(DEEP, dir, mount), { id: mount });
	}

	/**
	 * Store an object in a nested file's export, have `other` keep it, take the file off the api and ask about the kept
	 * object, before the take as after it.
	 * @param {string|null} target - The target the deny is for, or null for no rule.
	 * @param {Array<string|null|Function>} shape - One row of {@link DEEP_SHAPES}.
	 * @param {string} place - One of {@link PLACES}.
	 * @returns {Promise<object>} The answers before the take and after it.
	 */
	async function deepScenario(target, [dir, mount, at, take], place) {
		await loadDeep(dir, mount, target);
		const act = async (root) => {
			const parts = at.split(".");
			const last = parts.pop();
			let holder = root;
			for (const part of parts) holder = holder[part];
			// Reading the export's object first loads the file in lazy mode, where an assignment into an
			// unloaded node does not reach the file.
			await root.other.read(`${at}.config`);
			holder[last].config.extra = KEPT_VALUE();
			await root.other.keep(`${at}.config.extra`);
			// The object is only read before the take: a write here would land in the run with no rule and
			// leave the two runs' kept objects in different states.
			return { before: { read: await root.other.keptRead("k"), list: await root.other.keptList() } };
		};
		const run = async (body) => {
			if (place === "wholly in a run") {
				return api.slothlet.context.run.self({}, async (view) => {
					const kept = await body(view);
					await take(view, api);
					return { ...kept, after: await observeKept(view) };
				});
			}
			const kept = await body(api);
			await take(api, api);
			if (place === "read in a run")
				return api.slothlet.context.run.self({}, async (view) => ({ ...kept, after: await observeKept(view) }));
			return { ...kept, after: await observeKept(api) };
		};
		return run(act);
	}

	describe.each(Object.entries(DEEP_SHAPES))("%s", (_name, shape) => {
		it.each(["outside a run", "read in a run"])(
			"an exact deny on the file's own path answers as with no rule once the file is gone, %s",
			async (place) => {
				const seen = await deepScenario(shape[2], shape, place);
				const without = await deepScenario(null, shape, place);
				expect(seen.after).toEqual(without.after);
				expect(without.after.read).toBe(1);
				expect(without.after.list).toEqual(["deep", "k"]);
			}
		);
		// While the file stands the deny covers the stored object in eager mode. In lazy mode the standing
		// kept read answers as with no rule, so there is nothing to pin there.
		if (mode === "eager") {
			it.each(["outside a run", "read in a run"])(
				"an exact deny on the file's own path covers what is stored in the export while the file stands, %s",
				async (place) => {
					const seen = await deepScenario(shape[2], shape, place);
					expect(seen.before).toEqual({ read: "PERMISSION_DENIED", list: [] });
				}
			);
		}
	});

	it("the kept object of a deleted folder is read, listed and written", async () => {
		expect(await scenario("ex", "a folder of an added module, deleted", "outside a run")).toEqual({
			read: 1,
			deeper: 1,
			list: ["deep", "k"],
			write: "ok",
			writeDeeper: "ok",
			after: 2
		});
	});

	/** Objects of data, and what `other` keeps of them: the deny names an object of data that is then removed. */
	const DATA = {
		"an assigned object, a member kept": [
			"mod.secret",
			"mod.secret.inner",
			(root) => (root.mod.secret = { inner: { k: 1, deep: { x: 1 } } })
		],
		"an object assigned inside an assigned object": [
			"mod.secret",
			"mod.secret.a.inner",
			(root) => {
				root.mod.secret = { a: {} };
				root.mod.secret.a.inner = { k: 1, deep: { x: 1 } };
			}
		],
		"an object assigned inside an exported object": [
			"data.config",
			"data.config.extra.inner",
			(root) => (root.data.config.extra = { inner: { k: 1, deep: { x: 1 } } })
		]
	};

	describe.each(Object.entries(DATA))("%s", (_name, [target, at, store]) => {
		it.each(["outside a run", "read in a run"])("an exact deny on the removed object's path still covers it, %s", async (place) => {
			await load(target);
			store(api);
			await api.other.keep(at);
			const parts = target.split(".");
			delete api[parts[0]][parts[1]];
			const seen = place === "read in a run" ? await api.slothlet.context.run.self({}, async (view) => askKept(view)) : await askKept(api);
			expect(seen).toEqual({
				read: "PERMISSION_DENIED",
				deeper: "PERMISSION_DENIED",
				list: [],
				write: "PERMISSION_DENIED",
				writeDeeper: "PERMISSION_DENIED",
				after: "PERMISSION_DENIED"
			});
		});
	});

	it("an exact deny on the file above an exported object does not cover what was stored in it", async () => {
		const run = async (target) => {
			await load(target);
			api.data.config.extra = { inner: { k: 1, deep: { x: 1 } } };
			await api.other.keep("data.config.extra.inner");
			delete api.data;
			return askKept(api);
		};
		const denied = await run("data");
		expect(denied).toEqual(await run(null));
	});

	/**
	 * How often a module Proxy's descriptor trap runs while `other` reads, lists and writes below the Proxy.
	 * @param {string} target - The target the deny is for.
	 * @returns {Promise<{runs: number, answers: Array<*>}>} The runs and the answers.
	 */
	async function trapRuns(target) {
		await load(target);
		await api.trapped.traps();
		const before = await api.trapped.traps();
		const answers = [
			await api.other.list("trapped.dProxy"),
			await api.other.list("trapped.dProxy.inner"),
			await api.other.read("trapped.dProxy.inner.k"),
			await api.other.list("trapped.dProxy.inner.nested"),
			await api.other.write("trapped.dProxy.inner.nested.z", 2),
			await api.other.read("trapped.dProxy.inner.nested.z")
		];
		return { runs: (await api.trapped.traps()) - before, answers };
	}

	it("a deny below a module's Proxy runs its descriptor trap no more often than a deny elsewhere", async () => {
		const unrelated = await trapRuns("mod.nothing");
		const below = await trapRuns("trapped.dProxy.inner");
		expect(below.runs).toBeLessThanOrEqual(unrelated.runs);
		expect(below.answers).toEqual([[], [], "PERMISSION_DENIED", [], "PERMISSION_DENIED", "PERMISSION_DENIED"]);
	});
});
