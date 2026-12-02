/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-host-front-closings.test.vitest.mjs
 *	@Date: 2026-12-01T00:00:00-08:00 (1796112000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T00:58:54-08:00 (1796201934)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A closing (a `preventExtensions`, a `freeze`, a prototype change) the host makes through a front in a
 * run that has a tree of its own (#981), and one module code makes through its own view of an object (#1137).
 * @description
 * The host closes or re-prototypes what a front stands for: a built-in the run's tree holds at a path (`api.data.map`,
 * a path front), a built-in held in one (`api.data.outer.get("inner")`, a held front over the run's copy), or a plain
 * object held in one (`api.data.holder.get("o")` for an object the instance held before the run, a held front over the
 * run's view). The closing reaches the instance's object, as the host's other writes through the front do, and no
 * Proxy-invariant `TypeError` is ever thrown — before the fix, `Object.preventExtensions(api.data.map)` closed the
 * front's own target alone and `Reflect.ownKeys` then threw, `Object.freeze` on a held front threw, and a
 * `setPrototypeOf` changed the view only.
 *
 * The run's view of an object carries the closing too: the view's shell is closed as its content is, so a held front
 * over it takes the closing as plain JS does (its front used to refuse one, and a `freeze` was then half-applied on
 * the instance — closed, not frozen), and module code closing its own view of an object throws no Proxy-invariant
 * `TypeError` (its own keys and descriptors used to break once the view was closed). An object the instance closed
 * before the run reads closed in the run, as plain JS reads it.
 *
 * A front never closes its own target from an `isExtensible` read, so a front stands for whatever is at its path
 * after a replacement there, however it was closed before.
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
	// A held front over the run's view: a plain object the instance held before the run. Its closing is taken by the
	// view's own shell, as the host's closing of a plain object is.
	heldPreventExtensionsView: {
		before(h) {
			h.map.set("o", { x: 1 });
		},
		host(h) {
			const front = h.map.get("o");
			Object.preventExtensions(front);
			return { ext: Object.isExtensible(front), frozen: Object.isFrozen(front) };
		},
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
			inside: { ext: false, frozen: false },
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

		// A held front over a run's view takes a closing as plain JS does: the view's own shell is closed with the
		// stood-for object, so the front reports the closing, and the instance's object is frozen whole.
		it("a held front over a run's view takes a closing as plain JS does", async () => {
			const api = await load();
			api.data.map.set("o", { x: 1, w: 2 });
			const held = await inOwnTree(api, () => api.data.map.get("o"));
			expect(() => Object.freeze(held)).not.toThrow();
			expect(Object.isExtensible(api.data.map.get("o"))).toBe(false);
			expect(Object.isFrozen(api.data.map.get("o"))).toBe(true);
			expect(Object.isExtensible(held)).toBe(false);
			expect(Object.isFrozen(held)).toBe(true);
			expect(() => Reflect.ownKeys(held).map(String)).not.toThrow();
			expect(Reflect.ownKeys(held).map(String)).toEqual(["x", "w"]);
			expect(Object.getOwnPropertyDescriptor(held, "x")).toEqual({ value: 1, writable: false, enumerable: true, configurable: false });
		});

		// A closing made through a front after its run reaches the instance's object; a path front's own target (the
		// run's copy) is closed with it, and a held front over a run's view closes the view with the instance's object.
		it("a closing after the run reaches the instance", async () => {
			const api = await load();
			api.data.map.set("o", { x: 1, w: 2 });
			const keptMap = await inOwnTree(api, () => api.data.map);
			const keptHeld = await inOwnTree(api, () => api.data.map.get("o"));
			Object.preventExtensions(keptMap);
			expect(() => Object.freeze(keptHeld)).not.toThrow();
			expect(Object.isExtensible(keptMap)).toBe(false);
			expect(Object.isFrozen(keptMap)).toBe(true);
			expect(Object.isExtensible(api.data.map)).toBe(false);
			expect(() => Reflect.ownKeys(keptMap).map(String)).not.toThrow();
			expect(Object.isExtensible(api.data.map.get("o"))).toBe(false);
			expect(Object.isFrozen(api.data.map.get("o"))).toBe(true);
			expect(() => Reflect.ownKeys(keptHeld).map(String)).not.toThrow();
			expect(Reflect.ownKeys(keptHeld).map(String)).toEqual(["x", "w"]);
		});

		// A front whose stood-for object was closed without it (the host closed the instance's object at its path) keeps
		// answering what is at its path: a replacement there is followed, its own target never having been closed.
		it("a front follows a replacement at its path after its stood-for object was closed", async () => {
			const api = await load();
			const keptBytes = await inOwnTree(api, () => api.data.bytes);
			Object.preventExtensions(api.data.bytes);
			expect(Object.isExtensible(api.data.bytes)).toBe(false);
			api.data.bytes = new Uint8Array(8);
			expect(keptBytes.length).toBe(8);
			expect(Object.keys(keptBytes).length).toBe(8);
			expect(Object.isExtensible(keptBytes)).toBe(true);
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

		// Module code closing its own view of an object (a raw run view) throws no Proxy-invariant TypeError: the
		// view's shell is closed with the run's copy of the object, so its own keys and descriptors answer as they did.
		// The instance's object stays open, as a run's closing stays in the run.
		it("module code closes its own view of an object without a Proxy invariant", async () => {
			const api = await load();
			const seen = await inOwnTree(api, async () => {
				const prevent = await api.writer.closeRawView("preventExtensions");
				const state = await api.writer.rawViewState();
				const freeze = await api.writer.closeRawView("freeze");
				const frozen = await api.writer.rawViewState();
				return { prevent, state, freeze, frozen };
			});
			const plain = { x: 1 };
			Object.preventExtensions(plain);
			const plainState = {
				keys: Reflect.ownKeys(plain).map(String),
				isFrozen: Object.isFrozen(plain),
				isSealed: Object.isSealed(plain),
				isExtensible: Object.isExtensible(plain),
				descriptor: Object.getOwnPropertyDescriptor(plain, "x")?.configurable,
				read: plain.x
			};
			expect(seen.prevent).toBe("ok");
			expect(seen.state).toEqual(plainState);
			expect(seen.freeze).toBe("ok");
			Object.freeze(plain);
			const plainFrozen = {
				keys: Reflect.ownKeys(plain).map(String),
				isFrozen: Object.isFrozen(plain),
				isSealed: Object.isSealed(plain),
				isExtensible: Object.isExtensible(plain),
				descriptor: Object.getOwnPropertyDescriptor(plain, "x")?.configurable,
				read: plain.x
			};
			expect(seen.frozen).toEqual(plainFrozen);
			// Under full isolation the closing stayed in the run: the instance's object is as it was. Under partial one
			// module code's `self` is the instance's, so the closing reached it, as a module's write there does.
			if (isolation !== "partial") {
				const held = api.data.holder.get("o");
				expect(Object.isExtensible(held)).toBe(true);
				expect(Object.isFrozen(held)).toBe(false);
				expect(Object.getOwnPropertyDescriptor(held, "x")?.writable).toBe(true);
			}
		});

		// An object the instance closed before the run reads closed in the run, as plain JS reads it: the run's view of
		// it, through the host's front and through module code's own view alike.
		it("a view of an object the instance closed before the run reads closed", async () => {
			const api = await load();
			Object.freeze(api.data.holder.get("o"));
			const seen = await inOwnTree(api, async () => {
				const front = api.data.holder.get("o");
				return {
					isFrozen: Object.isFrozen(front),
					isExtensible: Object.isExtensible(front),
					descriptor: Object.getOwnPropertyDescriptor(front, "x"),
					module: await api.writer.rawViewState()
				};
			});
			const plain = Object.freeze({ x: 1 });
			expect(seen.isFrozen).toBe(true);
			expect(seen.isExtensible).toBe(false);
			expect(seen.descriptor).toEqual(Object.getOwnPropertyDescriptor(plain, "x"));
			expect(seen.module).toEqual({
				keys: ["x"],
				isFrozen: true,
				isSealed: true,
				isExtensible: false,
				descriptor: false,
				read: 1
			});
		});
	}
);
