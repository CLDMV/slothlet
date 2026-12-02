/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-host-front-closings.test.vitest.mjs
 *	@Date: 2026-12-01T00:00:00-08:00 (1796112000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T20:24:49-08:00 (1796185489)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A closing (a `preventExtensions`, a `freeze`, a prototype change) the host makes through a front in a
 * run that has a tree of its own (#981).
 * @description
 * The host closes or re-prototypes what a front stands for: a built-in the run's tree holds at a path (`api.data.map`,
 * a path front), a built-in held in one (`api.data.outer.get("inner")`, a held front over the run's copy), or a plain
 * object held in one (`api.data.map.get("o")` for an object the instance held before the run, a held front over the
 * run's view). The closing reaches the instance's object, as the host's other writes through the front do, and no
 * Proxy-invariant `TypeError` is ever thrown — before the fix, `Object.preventExtensions(api.data.map)` closed the
 * front's own target alone and `Reflect.ownKeys` then threw, `Object.freeze` on a held front threw, and a
 * `setPrototypeOf` changed the view only.
 *
 * One limit is pinned: a held front over a run's view refuses a closing — `Object.preventExtensions` and
 * `Object.freeze` on it throw — because answering success takes the front's own target closed, and the view (whose
 * own keys answer no longer matches its empty target) can never be closed without every later keys read of the front
 * throwing. The stood-for object takes the closing all the same, read back through the instance after the run, and
 * the front reports `isExtensible` from the view, which stays extensible. A `freeze` on such a front aborts at the
 * refused closing, so the instance's object is closed, not frozen.
 *
 * Every case is compared with the same steps on plain values, eager and lazy, async and live, full and partial
 * isolation.
 *
 * Fixture: `api_tests/api_test_run_host_front_values`, and `api_test_run_write_copies_extra` as the module the run
 * mounts.
 * @module tests/vitests/suites/run/run-host-front-closings
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_run_host_front_values/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["full", "partial"].map((isolation) => ({ mode, runtime, isolation })))
);

/**
 * A strict-mode write's answer: true, or the error's constructor name.
 * @param {function(): void} write - The write.
 * @returns {boolean|string} What it answered.
 */
function assigned(write) {
	try {
		write();
		return true;
	} catch (error) {
		return error.constructor.name;
	}
}

/**
 * The cases: the host's steps on `h` (`api.data`, or plain values) — `before` outside the run, the rest inside it —
 * and the host's steps after the run. A case whose front answers a closing refused (see the held fronts over run
 * views) pins its own answer in `inside`, compared instead of the twin's.
 * @type {Record<string, {before?: function(object): void, host: function(object): *, after: function(object): *, inside?: object}>}
 */
const CASES = {
	// A path front: the built-in the run's tree holds at the path.
	pathPreventExtensions: {
		host(h) {
			Object.preventExtensions(h.map);
			return { ext: Object.isExtensible(h.map), frozen: Object.isFrozen(h.map) };
		},
		after(h) {
			const wrote = assigned(() => (h.map.prop = 1));
			return { ext: Object.isExtensible(h.map), wrote, prop: h.map.prop, keys: Reflect.ownKeys(h.map).map(String) };
		}
	},
	// A held front over the run's copy: a built-in a front's object holds.
	heldPreventExtensions: {
		host(h) {
			const inner = h.outer.get("inner");
			Object.preventExtensions(inner);
			return { ext: Object.isExtensible(inner), frozen: Object.isFrozen(inner) };
		},
		after(h) {
			const wrote = assigned(() => (h.outer.get("inner").prop = 1));
			return { ext: Object.isExtensible(h.outer.get("inner")), wrote, prop: h.outer.get("inner").prop };
		}
	},
	// A held front over the run's view: a plain object the instance held before the run. Its closing is refused (the
	// front's own target — the view — can never be closed), and the instance's object takes it all the same.
	heldPreventExtensionsView: {
		before(h) {
			h.map.set("o", { x: 1 });
		},
		host(h) {
			const front = h.map.get("o");
			let closed;
			try {
				Object.preventExtensions(front);
				closed = true;
			} catch (error) {
				closed = error.constructor.name;
			}
			return { closed };
		},
		inside: { closed: "TypeError" },
		after(h) {
			const wrote = assigned(() => (h.map.get("o").y = 2));
			const held = h.map.get("o");
			return { wrote, ext: Object.isExtensible(held), keys: Object.keys(held), hasY: "y" in held };
		}
	},
	// A prototype change on a held front over the run's view: it succeeds, and reaches the instance's object.
	heldSetPrototypeOf: {
		before(h) {
			h.map.set("o", { x: 1 });
		},
		host(h) {
			const front = h.map.get("o");
			Object.setPrototypeOf(front, { inherited: 1 });
			return { inherited: front.inherited, protoInherited: Object.getPrototypeOf(front)?.inherited };
		},
		after(h) {
			const held = h.map.get("o");
			return {
				inherited: held.inherited,
				protoInherited: Object.getPrototypeOf(held)?.inherited,
				own: Object.hasOwn(held, "inherited")
			};
		}
	},
	// A path front frozen whole.
	pathFreeze: {
		host(h) {
			Object.freeze(h.map);
			return { frozen: Object.isFrozen(h.map), ext: Object.isExtensible(h.map) };
		},
		after(h) {
			h.map.set("late", 1);
			const wrote = assigned(() => (h.map.prop = 1));
			return { frozen: Object.isFrozen(h.map), size: h.map.size, wrote, prop: h.map.prop };
		}
	}
};

/**
 * The same host steps on plain values.
 * @param {string} name - A case's name.
 * @returns {{inside: *, after: *}} What the steps answered.
 */
function twinOf(name) {
	const h = { map: new Map([["a", 1]]), outer: new Map([["inner", new Map([["q", 1]])]]) };
	const state = CASES[name];
	state.before?.(h);
	const inside = state.host(h);
	return { inside, after: state.after(h) };
}

describe("the plain twin of each case", () => {
	it("reads the host's steps", () => {
		expect(twinOf("pathPreventExtensions")).toEqual({
			inside: { ext: false, frozen: true },
			after: { ext: false, wrote: "TypeError", prop: undefined, keys: [] }
		});
		expect(twinOf("heldPreventExtensions")).toEqual({
			inside: { ext: false, frozen: true },
			after: { ext: false, wrote: "TypeError", prop: undefined }
		});
		expect(twinOf("heldPreventExtensionsView")).toEqual({
			inside: { closed: true },
			after: { wrote: "TypeError", ext: false, keys: ["x"], hasY: false }
		});
		expect(twinOf("heldSetPrototypeOf")).toEqual({
			inside: { inherited: 1, protoInherited: 1 },
			after: { inherited: 1, protoInherited: 1, own: false }
		});
		expect(twinOf("pathFreeze")).toEqual({
			inside: { frozen: true, ext: false },
			after: { frozen: true, size: 2, wrote: "TypeError", prop: undefined }
		});
	});
});

describe.each(CONFIGS)(
	"a closing through a front in a run with a tree of its own ($mode, $runtime, $isolation isolation)",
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
			it("reaches the instance as the plain twin does, and never throws a Proxy invariant", async () => {
				const api = await load();
				// A case's before-steps put the values on the instance before the run, so the run's tree copies them and
				// the host reads fronts over the copies' views.
				CASES[name].before?.(api.data);
				const twin = twinOf(name);
				const kept = {};
				const inside = await inOwnTree(api, () => {
					const answered = CASES[name].host(api.data);
					// The fronts the host read, kept past the run for the no-throw reads.
					kept.map = api.data.map;
					kept.inner = api.data.outer.get("inner");
					kept.held = api.data.map.get("o");
					return answered;
				});
				if (CASES[name].inside !== undefined) {
					// The front answers the closing refused (its own target — the run's view — can never be closed); the
					// instance's object takes it all the same, which the after-steps read.
					expect(inside).toEqual(CASES[name].inside);
				} else {
					expect(inside).toEqual(twin.inside);
				}
				expect(CASES[name].after(api.data)).toEqual(twin.after);
				// Reading through the fronts kept from the run answers what the instance holds, and never throws.
				expect(() => Reflect.ownKeys(kept.map).map(String)).not.toThrow();
				expect(() => Reflect.ownKeys(kept.inner).map(String)).not.toThrow();
				if (kept.held !== undefined) {
					expect(() => Reflect.ownKeys(kept.held).map(String)).not.toThrow();
					expect(() => Object.keys(kept.held)).not.toThrow();
					expect(() => Object.isExtensible(kept.held)).not.toThrow();
				}
			});
		});

		// A held front over a run's view refuses a closing, and the closing's own effect still reaches the instance's
		// object. The limit: the front answers isExtensible from its own (the view, never closed), which stays
		// extensible.
		it("a held front over a run's view refuses a closing, and it still reaches the instance", async () => {
			const api = await load();
			api.data.map.set("o", { x: 1, w: 2 });
			const held = await inOwnTree(api, () => api.data.map.get("o"));
			expect(() => Object.freeze(held)).toThrow(TypeError);
			// The closing's own effect — the object takes no members — reached the instance's object. A freeze aborts at
			// the refused closing, so its per-member step never ran: the object is closed, not frozen.
			expect(Object.isExtensible(api.data.map.get("o"))).toBe(false);
			expect(Object.isFrozen(api.data.map.get("o"))).toBe(false);
			// The limit: the front answers from its own (the view), which stays extensible.
			expect(Object.isExtensible(held)).toBe(true);
			expect(Object.isFrozen(held)).toBe(false);
			expect(() => Reflect.ownKeys(held).map(String)).not.toThrow();
			expect(Reflect.ownKeys(held).map(String)).toEqual(["x", "w"]);
		});

		// A closing made through a front after its run reaches the instance's object; a path front's own target (the
		// run's copy) is closed with it, a held front over a run's view refuses and still delivers.
		it("a closing after the run reaches the instance", async () => {
			const api = await load();
			api.data.map.set("o", { x: 1, w: 2 });
			const keptMap = await inOwnTree(api, () => api.data.map);
			const keptHeld = await inOwnTree(api, () => api.data.map.get("o"));
			Object.preventExtensions(keptMap);
			expect(() => Object.freeze(keptHeld)).toThrow(TypeError);
			expect(Object.isExtensible(keptMap)).toBe(false);
			expect(Object.isFrozen(keptMap)).toBe(true);
			expect(Object.isExtensible(api.data.map)).toBe(false);
			expect(() => Reflect.ownKeys(keptMap).map(String)).not.toThrow();
			expect(Object.isExtensible(api.data.map.get("o"))).toBe(false);
			expect(() => Reflect.ownKeys(keptHeld).map(String)).not.toThrow();
			expect(Reflect.ownKeys(keptHeld).map(String)).toEqual(["x", "w"]);
		});

		it("a prototype change after the run reaches the instance", async () => {
			const api = await load();
			api.data.map.set("o", { x: 1 });
			const keptHeld = await inOwnTree(api, () => api.data.map.get("o"));
			Object.setPrototypeOf(keptHeld, { inherited: 1 });
			const held = api.data.map.get("o");
			expect(held.inherited).toBe(1);
			expect(Object.getPrototypeOf(held)?.inherited).toBe(1);
			expect(Object.hasOwn(held, "inherited")).toBe(false);
		});
	}
);
