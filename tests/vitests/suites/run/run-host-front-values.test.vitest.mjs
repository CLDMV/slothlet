/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-host-front-values.test.vitest.mjs
 *	@Date: 2026-12-01T15:04:17-08:00 (1796166257)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T15:27:57-08:00 (1796167677)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What the host hands the instance, and what it reaches, through a front over a run's copy of a
 * built-in in a run that has a tree of its own (#981).
 * @description
 * A file exports a `Map`, a `Set`, a `Map` holding a `Map`, and a `Uint8Array`. Once a run mounts a module with
 * `api.slothlet.api.add()` (so the run has a tree of its own), the host reads each through `api` as a front over the
 * run's copy. The host's changes reach the instance; module code's writes through `self` stay in the run. So:
 *
 * - a front the host passes to a write (a method's argument, a brand call's, a descriptor's value) or assigns at
 *   another path is stored on the instance as the instance's object at the front's path, never as the front or the
 *   run's copy, and module code's writes in the run don't show through it after the run;
 * - a value the host reads through a front's method (a `Map` held in a `Map`, a plain object held in a `Map`) is
 *   one the host's writes reach the instance through;
 * - a method read off a front, called on another receiver, and a write through an object inheriting from a front,
 *   act on that receiver, as on plain values;
 * - module code's writes in a nested run with a tree of its own stay in that run.
 *
 * Every case is compared with the same host steps on plain values (module code's steps left out, since they never
 * reach the instance), eager and lazy, async and live, full and partial isolation.
 *
 * Fixture: `api_tests/api_test_run_host_front_values`, and `api_test_run_write_copies_extra` as the module the run
 * mounts.
 * @module tests/vitests/suites/run/run-host-front-values
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeValues, readValues } from "../../../../api_tests/api_test_run_host_front_values/lib/values.mjs";

const BASE = path.resolve("api_tests/api_test_run_host_front_values/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["full", "partial"].map((isolation) => ({ mode, runtime, isolation })))
);

/**
 * The cases: the host's steps on `h` (`api.data`, or plain values), module code's steps (left out of the plain twin),
 * and the host's steps after the run.
 * @type {Record<string, {host: function(object): *, module?: function(object): Promise<*>, after?: function(object): *}>}
 */
const CASES = {
	// A front passed as a method's argument, a brand call's, and a descriptor's value.
	frontAsArgument: {
		host(h) {
			h.map.set("v", h.set);
			h.map.set(h.set, "k");
			h.outer.set("v", h.map);
			Map.prototype.set.call(h.outer, "w", h.set);
			Object.defineProperty(h.map, "prop", { value: h.set, configurable: true, writable: true, enumerable: false });
		},
		async module(api) {
			await api.writer.write("map", "modw");
		},
		after(h) {
			h.map.get("v").add("late");
		}
	},
	// A front assigned at another path.
	frontAssigned: {
		host(h) {
			h.other = h.map;
		},
		async module(api) {
			await api.writer.write("map", "selfw");
			await api.writer.write("other", "selfo");
		},
		after(h) {
			h.other.set("late", 1);
		}
	},
	// A front assigned back at its own path.
	frontAssignedBack: {
		host(h) {
			const map = h.map;
			h.map = map;
		},
		async module(api) {
			await api.writer.write("map", "selfw");
		}
	},
	// A built-in and a plain object read through a front's method, then written.
	heldValues: {
		host(h) {
			h.outer.get("inner").set("h", 1);
			h.map.set("o", { x: 1 });
			h.map.get("o").x = 2;
			h.map.set("i", h.outer.get("inner"));
			return { inner: h.outer.get("inner").has("h"), x: h.map.get("o").x, same: h.map.get("i") === h.outer.get("inner") };
		},
		async module(api) {
			await api.writer.writeInner("modInner");
		},
		after(h) {
			h.map.get("i").set("late", 1);
		}
	}
};

/**
 * The same host steps on plain values.
 * @param {string} name - A case's name.
 * @returns {{inside: *, after: object}} What the steps answered, and what the values read after.
 */
function twinOf(name) {
	const h = makeValues();
	const inside = CASES[name].host(h);
	CASES[name].after?.(h);
	return { inside, after: readValues(h) };
}

describe("the plain twin of each case", () => {
	it("reads the host's steps", () => {
		expect(twinOf("frontAsArgument").after).toMatchObject({ map: ["a", "v", "<set>"], mapProp: "<set>", set: ["s", "late"] });
		expect(twinOf("frontAssigned").after).toMatchObject({ other: "<map>", otherContent: ["a", "late"] });
		expect(twinOf("heldValues").inside).toEqual({ inner: true, x: 2, same: true });
	});
});

describe.each(CONFIGS)(
	"a front in a run with a tree of its own ($mode, $runtime, $isolation isolation)",
	({ mode, runtime, isolation }) => {
		const opened = [];

		afterEach(async () => {
			for (const api of opened.splice(0)) await api.slothlet.shutdown();
		});

		/**
		 * Load the fixture, with its files loaded.
		 * @returns {Promise<object>} The api.
		 */
		async function load() {
			const api = await slothlet({ base: BASE, mode, runtime, silent: true, scope: { isolation } });
			opened.push(api);
			await api.data.mapKeys();
			await api.writer.keys();
			return api;
		}

		let mounts = 0;
		/**
		 * Run `fn` after the host mounts a module, so the run has a tree of its own.
		 * @param {object} api - The api.
		 * @param {function(): *} fn - What runs after the mount.
		 * @returns {Promise<*>} What `fn` answered.
		 */
		function inOwnTree(api, fn) {
			return api.slothlet.context.run({}, async () => {
				const id = "extra" + mounts++;
				await api.slothlet.api.add(id, EXTRA, { id });
				return fn();
			});
		}

		describe.each(Object.keys(CASES))("%s", (name) => {
			it("reaches the instance as the plain twin does, and module code's writes don't", async () => {
				const api = await load();
				const { host, module } = CASES[name];
				const inside = await inOwnTree(api, async () => {
					const answered = host(api.data);
					if (module) await module(api);
					return answered;
				});
				CASES[name].after?.(api.data);
				const twin = twinOf(name);
				expect(inside).toEqual(twin.inside);
				expect(readValues(api.data)).toEqual(twin.after);
			});
		});

		// The front writes through to the instance for the host's own writes only: module code handed it writes the run's
		// copy, as its writes through `self` do.
		it("module code handed a front writes the run's copy, and the instance is as it was", async () => {
			const api = await load();
			const inside = await inOwnTree(api, async () => {
				await api.writer.put(api.data.map, "fromWriter");
				return [...api.data.map.keys()];
			});
			expect(inside).toEqual(["a", "fromWriter"]);
			expect([...api.data.map.keys()]).toEqual(["a"]);
		});

		it("a method read off a front acts on the receiver it is called on", async () => {
			const api = await load();
			const inside = await inOwnTree(api, () => {
				const set = api.data.map.set;
				const own = new Map();
				const answered = set.call(own, "z", 1);
				return { own: [...own], same: answered === own };
			});
			expect(inside).toEqual({ own: [["z", 1]], same: true });
			expect([...api.data.map.keys()]).toEqual(["a"]);
		});

		it("a write through an object inheriting from a front lands on that object", async () => {
			const api = await load();
			const inside = await inOwnTree(api, () => {
				const heir = Object.create(api.data.map);
				heir.foo = 1;
				return { own: Object.hasOwn(heir, "foo"), onFront: Object.hasOwn(api.data.map, "foo") };
			});
			expect(inside).toEqual({ own: true, onFront: false });
			expect(Object.hasOwn(api.data.map, "foo")).toBe(false);
		});

		it("module code's writes in a nested run with a tree of its own stay in that run", async () => {
			const api = await load();
			const seen = await inOwnTree(api, async () => {
				const before = { self: await api.writer.keys(), host: [...api.data.map.keys()] };
				const inner = await api.slothlet.context.run({}, async () => {
					await api.slothlet.api.add("inner", EXTRA, { id: "inner" });
					await api.writer.write("map", "innerMod");
					return await api.writer.keys();
				});
				return { before, inner, self: await api.writer.keys(), host: [...api.data.map.keys()] };
			});
			expect(seen.inner).toEqual(["a", "innerMod"]);
			expect({ self: seen.self, host: seen.host }).toEqual(seen.before);
			expect([...api.data.map.keys()]).toEqual(["a"]);
		});

		// Outside the run whose tree holds its copy, a front stands for the instance's object at its path: read as the code
		// using it reads that object (the instance's itself outside runs, a run's own copy of it in a run).
		it("a front stored inside a value the host writes reads the instance's object after the run", async () => {
			const api = await load();
			await inOwnTree(api, async () => {
				api.data.x = { m: api.data.map };
				api.data.map.set("h", 1);
				await api.writer.write("map", "modw");
			});
			const h = makeValues();
			h.x = { m: h.map };
			h.map.set("h", 1);
			expect([...api.data.x.m.keys()]).toEqual([...h.x.m.keys()]);
			api.data.x.m.set("late", 1);
			h.x.m.set("late", 1);
			expect([...api.data.map.keys()]).toEqual([...h.map.keys()]);
			expect([...api.data.x.m.keys()]).toEqual([...h.map.keys()]);
			expect(api.data.x.m.has("modw")).toBe(false);
		});

		it("a front the host keeps reads and writes the instance's object after the run", async () => {
			const api = await load();
			const kept = await inOwnTree(api, async () => {
				const map = api.data.map;
				await api.writer.write("map", "modw");
				return map;
			});
			expect([...kept.keys()]).toEqual(["a"]);
			expect(kept.set("z", 1) === kept).toBe(true);
			expect(Map.prototype.set.call(kept, "y", 2) === kept).toBe(true);
			expect([...api.data.map.keys()]).toEqual(["a", "z", "y"]);
			expect([...kept.keys()]).toEqual(["a", "z", "y"]);
			expect([kept.size, kept.has("y"), Object.keys(kept), "size" in kept]).toEqual([3, true, [], true]);
		});

		it("a front the host keeps, used in another run with a tree of its own, writes the instance and that run's copy", async () => {
			const api = await load();
			const kept = await inOwnTree(api, () => api.data.map);
			const seen = await inOwnTree(api, async () => {
				kept.set("r2", 1);
				return { host: [...api.data.map.keys()], self: await api.writer.keys(), kept: [...kept.keys()] };
			});
			expect(seen).toEqual({ host: ["a", "r2"], self: ["a", "r2"], kept: ["a", "r2"] });
			expect([...api.data.map.keys()]).toEqual(["a", "r2"]);
		});

		it("a front the host keeps, used in another run without a tree of its own, writes the instance", async () => {
			const api = await load();
			const kept = await inOwnTree(api, () => api.data.map);
			const seen = await api.slothlet.context.run({}, () => {
				kept.set("r2", 1);
				return [...api.data.map.keys()];
			});
			expect(seen).toEqual(["a", "r2"]);
			expect([...api.data.map.keys()]).toEqual(["a", "r2"]);
		});

		it("a front module code keeps writes its run's copy in another run, and the instance outside runs", async () => {
			const api = await load();
			await inOwnTree(api, () => api.writer.keep(api.data.map));
			const inRun = await inOwnTree(api, () => api.writer.useKept("inRun"));
			expect(inRun).toEqual(["a", "inRun"]);
			expect([...api.data.map.keys()]).toEqual(["a"]);
			expect(await api.writer.useKept("outside")).toEqual(["a", "outside"]);
			expect([...api.data.map.keys()]).toEqual(["a", "outside"]);
		});

		it("a front over a value only the run held reads as an empty one after the run", async () => {
			const api = await load();
			const fresh = await inOwnTree(api, async () => {
				await api.writer.writeFresh("m");
				const front = api.data.fresh;
				return { front, inside: [...front.keys()] };
			});
			expect(fresh.inside).toEqual(["m"]);
			expect([...fresh.front.keys()]).toEqual([]);
			expect(fresh.front instanceof Map).toBe(true);
			expect("fresh" in api.data).toBe(false);
		});

		// Building a nested run's tree carries what the tree it copies holds into the new tree: the framework's writes, never
		// the host's, so none reaches the instance.
		it("building a nested run's tree changes nothing on the instance's tree", async () => {
			const api = await load();
			const before = { map: api.data.map, set: api.data.set, bytes: api.data.bytes };
			await inOwnTree(api, () =>
				api.slothlet.context.run({}, async () => {
					await api.slothlet.api.add("inner", EXTRA, { id: "inner" });
					return api.writer.keys();
				})
			);
			expect({ map: api.data.map, set: api.data.set, bytes: api.data.bytes }).toEqual(before);
			expect([api.data.map === before.map, api.data.set === before.set, api.data.bytes === before.bytes]).toEqual([true, true, true]);
		});

		it("module code's writes in a nested run with a tree of its own, opened in a run without one, stay in that run", async () => {
			const api = await load();
			const seen = await api.slothlet.context.run({}, async () => {
				const keys = await api.slothlet.context.run({}, async () => {
					await api.slothlet.api.add("inner", EXTRA, { id: "inner" });
					await api.writer.write("map", "innerMod");
					return await api.writer.keys();
				});
				return { keys, self: await api.writer.keys() };
			});
			expect(seen).toEqual({ keys: ["a", "innerMod"], self: ["a"] });
			expect([...api.data.map.keys()]).toEqual(["a"]);
		});
	}
);
