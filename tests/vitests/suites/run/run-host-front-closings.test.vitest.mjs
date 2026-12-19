/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-host-front-closings.test.vitest.mjs
 *	@Date: 2026-12-01T00:00:00-08:00 (1796112000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T13:51:06-08:00 (1796248266)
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
 * A read that answers the error's constructor name instead of throwing, as the fixture's module reads do.
 * @param {function(): *} read - The read.
 * @returns {*} What it read, or the error's constructor name.
 */
function attempt(read) {
	try {
		return read();
	} catch (error) {
		return "THREW " + error.constructor.name;
	}
}

/**
 * The `util.inspect` hook a node's array shell carries (see `defineProxyInspect` in handlers/unified-wrapper/values):
 * slothlet's own, which a closed front's own keys answer and a node's own keys leave out. Not a member of the array.
 * @type {symbol}
 */
const INSPECT = Symbol.for("nodejs.util.inspect.custom");

/**
 * A value's own keys as names, without the inspect hook a node's array shell carries.
 * @param {object} object - The value.
 * @returns {Array<string>} The names.
 */
function ownKeyNames(object) {
	return Reflect.ownKeys(object)
		.filter((key) => key !== INSPECT)
		.map(String);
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
	},
	// An array the run's tree holds at a path, frozen through its path front.
	pathArrayFreeze: {
		host(h) {
			Object.freeze(h.list);
			return {
				frozen: Object.isFrozen(h.list),
				ext: Object.isExtensible(h.list),
				spread: [...h.list],
				keys: ownKeyNames(h.list),
				length: Object.getOwnPropertyDescriptor(h.list, "length")
			};
		},
		after(h) {
			const push = assigned(() => h.list.push(4));
			const setLength = assigned(() => (h.list.length = 1));
			return { frozen: Object.isFrozen(h.list), spread: [...h.list], push, setLength, keys: ownKeyNames(h.list) };
		}
	},
	// An array held in a `Map`, frozen through its held front over the run's view of it.
	heldArrayFreeze: {
		before(h) {
			h.map.set("arr", [1, 2]);
		},
		host(h) {
			const front = h.map.get("arr");
			Object.freeze(front);
			return {
				frozen: Object.isFrozen(front),
				ext: Object.isExtensible(front),
				spread: [...front],
				keys: Reflect.ownKeys(front).map(String),
				length: Object.getOwnPropertyDescriptor(front, "length"),
				first: front[0]
			};
		},
		after(h) {
			const arr = h.map.get("arr");
			const push = assigned(() => arr.push(3));
			return {
				frozen: Object.isFrozen(arr),
				ext: Object.isExtensible(arr),
				spread: [...arr],
				keys: Reflect.ownKeys(arr).map(String),
				push
			};
		}
	},
	// A write between two closings on a held front over the run's view of an object: the host seals what the front
	// stands for, writes a member, and freezes it — the write is seen by the freeze, as plain JS takes it.
	heldSealWriteFreeze: {
		before(h) {
			h.map.set("o", { x: 1 });
		},
		host(h) {
			const front = h.map.get("o");
			Object.seal(front);
			const write = assigned(() => (front.x = 2));
			Object.freeze(front);
			return {
				write,
				frozen: Object.isFrozen(front),
				read: front.x,
				keys: Reflect.ownKeys(front).map(String),
				descriptor: Object.getOwnPropertyDescriptor(front, "x")
			};
		},
		after(h) {
			const held = h.map.get("o");
			return { frozen: Object.isFrozen(held), read: held.x, keys: Reflect.ownKeys(held).map(String) };
		}
	},
	// The same, with `preventExtensions` first: the object stays open to its own members' writes until the freeze.
	heldPEWriteFreeze: {
		before(h) {
			h.map.set("o", { x: 1 });
		},
		host(h) {
			const front = h.map.get("o");
			Object.preventExtensions(front);
			const write = assigned(() => (front.x = 3));
			Object.freeze(front);
			return {
				write,
				frozen: Object.isFrozen(front),
				read: front.x,
				keys: Reflect.ownKeys(front).map(String),
				descriptor: Object.getOwnPropertyDescriptor(front, "x")
			};
		},
		after(h) {
			const held = h.map.get("o");
			return { frozen: Object.isFrozen(held), read: held.x, keys: Reflect.ownKeys(held).map(String) };
		}
	},
	// A write between two closings on an array: an index written after a closing is frozen with the array, and an
	// index the run dropped (a `length` write) is dropped from the front's answers too.
	heldArrayPEWriteFreeze: {
		before(h) {
			h.map.set("arr", [1, 2]);
		},
		host(h) {
			const front = h.map.get("arr");
			Object.preventExtensions(front);
			const write = assigned(() => (front[0] = 9));
			Object.freeze(front);
			return { write, frozen: Object.isFrozen(front), first: front[0], spread: [...front], keys: Reflect.ownKeys(front).map(String) };
		},
		after(h) {
			const arr = h.map.get("arr");
			return { frozen: Object.isFrozen(arr), spread: [...arr], keys: Reflect.ownKeys(arr).map(String) };
		}
	},
	heldArrayLengthWriteFreeze: {
		before(h) {
			h.map.set("arr", [1, 2]);
		},
		host(h) {
			const front = h.map.get("arr");
			Object.preventExtensions(front);
			const setLength = assigned(() => (front.length = 1));
			Object.freeze(front);
			return {
				setLength,
				frozen: Object.isFrozen(front),
				spread: [...front],
				length: front.length,
				keys: Reflect.ownKeys(front).map(String)
			};
		},
		after(h) {
			const arr = h.map.get("arr");
			return { frozen: Object.isFrozen(arr), spread: [...arr], keys: Reflect.ownKeys(arr).map(String) };
		}
	}
};

/**
 * The same host steps on plain values.
 * @param {string} name - A case's name.
 * @returns {{inside: *, after: *}} What the steps answered.
 */
function twinOf(name) {
	const h = { map: new Map([["a", 1]]), outer: new Map([["inner", new Map([["q", 1]])]]), list: [1, 2, 3] };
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
		expect(twinOf("pathArrayFreeze")).toEqual({
			inside: {
				frozen: true,
				ext: false,
				spread: [1, 2, 3],
				keys: ["0", "1", "2", "length"],
				length: { value: 3, writable: false, enumerable: false, configurable: false }
			},
			after: { frozen: true, spread: [1, 2, 3], push: "TypeError", setLength: "TypeError", keys: ["0", "1", "2", "length"] }
		});
		expect(twinOf("heldArrayFreeze")).toEqual({
			inside: {
				frozen: true,
				ext: false,
				spread: [1, 2],
				keys: ["0", "1", "length"],
				length: { value: 2, writable: false, enumerable: false, configurable: false },
				first: 1
			},
			after: { frozen: true, ext: false, spread: [1, 2], keys: ["0", "1", "length"], push: "TypeError" }
		});
		expect(twinOf("heldSealWriteFreeze")).toEqual({
			inside: {
				write: true,
				frozen: true,
				read: 2,
				keys: ["x"],
				descriptor: { value: 2, writable: false, enumerable: true, configurable: false }
			},
			after: { frozen: true, read: 2, keys: ["x"] }
		});
		expect(twinOf("heldPEWriteFreeze")).toEqual({
			inside: {
				write: true,
				frozen: true,
				read: 3,
				keys: ["x"],
				descriptor: { value: 3, writable: false, enumerable: true, configurable: false }
			},
			after: { frozen: true, read: 3, keys: ["x"] }
		});
		expect(twinOf("heldArrayPEWriteFreeze")).toEqual({
			inside: { write: true, frozen: true, first: 9, spread: [9, 2], keys: ["0", "1", "length"] },
			after: { frozen: true, spread: [9, 2], keys: ["0", "1", "length"] }
		});
		expect(twinOf("heldArrayLengthWriteFreeze")).toEqual({
			inside: { setLength: true, frozen: true, spread: [1], length: 1, keys: ["0", "length"] },
			after: { frozen: true, spread: [1], keys: ["0", "length"] }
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

		// A write module code makes between two of the host's closings: the host seals what a front stands for, module
		// code writes the member, the host freezes — the freeze takes the write, as plain JS takes it, and nothing
		// throws a Proxy invariant afterwards.
		it("a write module code makes between the host's closings is seen by the freeze", async () => {
			const api = await load();
			let kept;
			const seen = await inOwnTree(api, async () => {
				const front = api.data.holder.get("o");
				kept = front;
				const seal = attempt(() => {
					Object.seal(front);
					return "ok";
				});
				const write = await api.writer.writeMember("o", "x", 9);
				const freeze = attempt(() => {
					Object.freeze(front);
					return "ok";
				});
				return {
					seal,
					write,
					freeze,
					read: front.x,
					frozen: Object.isFrozen(front),
					keys: Reflect.ownKeys(front).map(String),
					descriptor: Object.getOwnPropertyDescriptor(front, "x")
				};
			});
			const plain = { x: 1 };
			Object.seal(plain);
			const plainWrite = attempt(() => {
				plain.x = 9;
				return plain.x;
			});
			Object.freeze(plain);
			expect(seen).toEqual({
				seal: "ok",
				write: plainWrite,
				freeze: "ok",
				read: plain.x,
				frozen: Object.isFrozen(plain),
				keys: Reflect.ownKeys(plain).map(String),
				descriptor: Object.getOwnPropertyDescriptor(plain, "x")
			});
			// The module's write stayed in the run, in either isolation: the run's tree is the run's own once it has one,
			// so the instance holds what the host's closings made there — sealed and frozen at the member it had.
			const held = api.data.holder.get("o");
			expect(Object.isFrozen(held)).toBe(true);
			expect(held.x).toBe(1);
			// The front the host kept answers the closed shell where the shell and the stood-for object differ: the
			// shell was frozen with the module's write, the instance's object with the host's, and a member the shell
			// holds fixed is answered as the shell holds it (a Proxy invariant).
			expect(kept.x).toBe(9);
			expect(Object.getOwnPropertyDescriptor(kept, "x")).toEqual({ value: 9, writable: false, enumerable: true, configurable: false });
		});

		// Module code's own closings with a write between them, on its own view of what `holder` holds — an object and
		// an array — answer as the same steps on plain values do, with no Proxy-invariant TypeError anywhere. Each step
		// runs on a member of its own, so no case starts where another left off.
		it("module code's own closings with a write between them answer as plain JS does", async () => {
			const api = await load();
			api.data.holder.set("o1", { x: 1 });
			api.data.holder.set("o2", { x: 1 });
			api.data.holder.set("a1", [1, 2]);
			api.data.holder.set("a2", [1, 2]);
			const seen = await inOwnTree(api, async () => ({
				objectSeal: await api.writer.closeWriteFreeze("o1", "seal"),
				objectPE: await api.writer.closeWriteFreeze("o2", "preventExtensions"),
				arraySeal: await api.writer.closeWriteFreeze("a1", "seal", "0", 9),
				arrayPE: await api.writer.closeWriteFreeze("a2", "preventExtensions", "0", 9)
			}));
			const look = (object, key) => ({
				isExtensible: Object.isExtensible(object),
				isFrozen: Object.isFrozen(object),
				isSealed: Object.isSealed(object),
				keys: Reflect.ownKeys(object).map(String),
				descriptor: JSON.stringify(Object.getOwnPropertyDescriptor(object, key)) ?? "undefined",
				read: object[key],
				has: key in object
			});
			const twin = (object, how, prop, value) => {
				Object[how](object);
				const write = attempt(() => {
					object[prop] = value;
					return object[prop];
				});
				Object.freeze(object);
				return { close: "ok", write, freeze: "ok", look: look(object, prop) };
			};
			expect(seen.objectSeal).toEqual(twin({ x: 1 }, "seal", "x", 2));
			expect(seen.objectPE).toEqual(twin({ x: 1 }, "preventExtensions", "x", 2));
			expect(seen.arraySeal).toEqual(twin([1, 2], "seal", "0", 9));
			expect(seen.arrayPE).toEqual(twin([1, 2], "preventExtensions", "0", 9));
			// The closings stayed in the run, in either isolation: the run's tree is the run's own once it has one.
			const held = api.data.holder.get("o1");
			expect(Object.isFrozen(held)).toBe(false);
			expect(Object.isExtensible(held)).toBe(true);
			const heldArray = api.data.holder.get("a1");
			expect(Object.isFrozen(heldArray)).toBe(false);
		});

		// Module code's own frozen view of an array reads frozen consistently once the run is over, and the instance's
		// array keeps what the run's closing left it under full isolation.
		it("module code's own frozen view of an array reads frozen after the run", async () => {
			const api = await load();
			const seen = await inOwnTree(api, () => api.writer.closeAndKeep("arr", "freeze", false, "0"));
			expect(seen.close).toBe("ok");
			expect(seen.look.isFrozen).toBe(true);
			expect(seen.look.isExtensible).toBe(false);
			expect(seen.look.keys).toEqual(["0", "1", "length"]);
			const after = await api.writer.readClosed("0");
			expect(after.isFrozen).toBe(true);
			expect(after.isExtensible).toBe(false);
			expect(after.keys).toEqual(["0", "1", "length"]);
			expect(after.read).toBe(1);
			// The closing stayed in the run, in either isolation: the run's tree is the run's own once it has one.
			const held = api.data.holder.get("arr");
			expect(Object.isFrozen(held)).toBe(false);
			expect(Object.isExtensible(held)).toBe(true);
		});

		// An array and a built-in the instance closed before the run read closed in the run, through the host's front
		// and through the module's own copy of the built-in alike. Every read of the front answers, as on plain values.
		it("an array and a built-in the instance closed before the run read closed in the run", async () => {
			const api = await load();
			Object.freeze(api.data.holder.get("arr"));
			Object.freeze(api.data.map);
			const seen = await inOwnTree(api, async () => {
				const front = api.data.holder.get("arr");
				return {
					isFrozen: Object.isFrozen(front),
					isExtensible: Object.isExtensible(front),
					keys: Reflect.ownKeys(front).map(String),
					spread: [...front],
					length: Object.getOwnPropertyDescriptor(front, "length"),
					first: front[0],
					moduleMap: await api.writer.builtinLook()
				};
			});
			const plainArray = Object.freeze([1, 2]);
			const plainMap = Object.freeze(new Map([["a", 1]]));
			expect(seen.isFrozen).toBe(true);
			expect(seen.isExtensible).toBe(false);
			expect(seen.keys).toEqual(Reflect.ownKeys(plainArray).map(String));
			expect(seen.spread).toEqual([...plainArray]);
			expect(seen.length).toEqual(Object.getOwnPropertyDescriptor(plainArray, "length"));
			expect(seen.first).toBe(1);
			expect(seen.moduleMap).toEqual({
				isExtensible: Object.isExtensible(plainMap),
				isFrozen: Object.isFrozen(plainMap),
				isSealed: Object.isSealed(plainMap),
				keys: Reflect.ownKeys(plainMap).map(String),
				descriptor: JSON.stringify(Object.getOwnPropertyDescriptor(plainMap, "length")) ?? "undefined",
				read: undefined,
				has: false
			});
		});

		// A front the host closed after its run follows what its stood-for object loses later: a member module code
		// deletes on the instance is answered gone, with no Proxy-invariant TypeError and no stale key reported.
		it("a front the host closed after its run answers its stood-for object's later deletion", async () => {
			const api = await load();
			api.data.holder.set("o", { x: 1, w: 2 });
			const kept = await inOwnTree(api, () => {
				const front = api.data.holder.get("o");
				front.x;
				return front;
			});
			Object.preventExtensions(kept);
			expect(await api.writer.deleteMember("o", "x")).toBe(true);
			// The same steps on a plain value: the closing, then the deletion the module makes on the instance's object.
			const plain = Object.preventExtensions({ x: 1, w: 2 });
			Reflect.deleteProperty(plain, "x");
			expect(() => Reflect.ownKeys(kept).map(String)).not.toThrow();
			expect(Reflect.ownKeys(kept).map(String)).toEqual(Reflect.ownKeys(plain).map(String));
			expect("x" in kept).toBe(false);
			expect(Object.getOwnPropertyDescriptor(kept, "x")).toBeUndefined();
			expect(Object.isFrozen(kept)).toBe(Object.isFrozen(plain));
			expect(kept.w).toBe(2);
			expect(Object.keys(kept)).toEqual(Object.keys(plain));
		});

		// A front closed in a run whose module code then deleted a member stands for the instance's object, which kept
		// it: the front's closed own target cannot take the member back, so it answers the closed shell's — the member
		// is reported gone, as the limit in docs/CONTEXT-PROPAGATION.md records. Nothing throws.
		it("a front closed in a run whose module then deleted a member answers its closed shell", async () => {
			const api = await load();
			api.data.holder.set("o", { x: 1, w: 2 });
			const kept = await inOwnTree(api, async () => {
				const front = api.data.holder.get("o");
				Object.preventExtensions(front);
				front.x;
				const deleted = await api.writer.deleteMember("o", "x");
				return { front, deleted };
			});
			expect(kept.deleted).toBe(true);
			expect(() => Reflect.ownKeys(kept.front).map(String)).not.toThrow();
			expect(() => Object.getOwnPropertyDescriptor(kept.front, "x")).not.toThrow();
			expect(Reflect.ownKeys(kept.front).map(String)).toEqual(["w"]);
			expect(Object.getOwnPropertyDescriptor(kept.front, "x")).toBeUndefined();
			// The module's deletion stayed in the run, in either isolation: the run's tree is the run's own once it has
			// one, so the instance's object keeps the member, closed as the host's closing left it.
			const held = api.data.holder.get("o");
			expect("x" in held).toBe(true);
			expect(Object.isExtensible(held)).toBe(false);
		});

		// What the instance's object tightens after the front's own target was closed — module code freezing it, or
		// the host sealing it directly — the front reports as plain JS reads it: its closed target takes the
		// stood-for object's non-configurable and non-writable attributes, per member.
		it("a front the host closed after its run answers what the instance's object froze after it", async () => {
			const api = await load();
			const kept = await inOwnTree(api, () => {
				const front = api.data.holder.get("o");
				front.x;
				return front;
			});
			expect(
				attempt(() => {
					Object.preventExtensions(kept);
					return "ok";
				})
			).toBe("ok");
			expect(await api.writer.closeOnInstance("o", "freeze")).toBe("ok");
			// The same steps on a plain value: the closing, then the freeze the module makes on the object.
			const plain = Object.preventExtensions({ x: 1 });
			Object.freeze(plain);
			expect(Object.isFrozen(kept)).toBe(true);
			expect(Object.isSealed(kept)).toBe(true);
			expect(Object.getOwnPropertyDescriptor(kept, "x")).toEqual(Object.getOwnPropertyDescriptor(plain, "x"));
			expect(attempt(() => (kept.x = 9))).toBe("THREW TypeError");
			const held = api.data.holder.get("o");
			expect(Object.getOwnPropertyDescriptor(held, "x")).toEqual(Object.getOwnPropertyDescriptor(plain, "x"));
		});

		it("a front the host closed after its run answers what the instance's object sealed after it", async () => {
			const api = await load();
			const kept = await inOwnTree(api, () => {
				const front = api.data.holder.get("o");
				front.x;
				return front;
			});
			expect(
				attempt(() => {
					Object.preventExtensions(kept);
					return "ok";
				})
			).toBe("ok");
			// The host seals the instance's object itself, not through the front.
			Object.seal(api.data.holder.get("o"));
			const plain = Object.preventExtensions({ x: 1 });
			Object.seal(plain);
			expect(Object.isSealed(kept)).toBe(true);
			expect(Object.isFrozen(kept)).toBe(false);
			expect(Object.getOwnPropertyDescriptor(kept, "x")).toEqual(Object.getOwnPropertyDescriptor(plain, "x"));
		});

		it("a front over an array the host closed after its run answers what the instance's array froze after it", async () => {
			const api = await load();
			const kept = await inOwnTree(api, () => {
				const front = api.data.holder.get("arr");
				front[0];
				return front;
			});
			expect(
				attempt(() => {
					Object.preventExtensions(kept);
					return "ok";
				})
			).toBe("ok");
			expect(await api.writer.closeOnInstance("arr", "freeze")).toBe("ok");
			// The same steps on a plain value: the closing, then the freeze the module makes on the array.
			const plain = Object.preventExtensions([1, 2]);
			Object.freeze(plain);
			expect(Object.isFrozen(kept)).toBe(true);
			expect(Object.getOwnPropertyDescriptor(kept, "0")).toEqual(Object.getOwnPropertyDescriptor(plain, "0"));
			expect(Object.getOwnPropertyDescriptor(kept, "length")).toEqual(Object.getOwnPropertyDescriptor(plain, "length"));
			expect(attempt(() => (kept[0] = 9))).toBe("THREW TypeError");
			const held = api.data.holder.get("arr");
			expect(Object.getOwnPropertyDescriptor(held, "0")).toEqual(Object.getOwnPropertyDescriptor(plain, "0"));
		});

		// A member the closed shell still holds configurable can take any redefinition the stood-for object makes of
		// it, even on the non-extensible target — the front takes the stood-for descriptor as a whole (a data member
		// turned accessor, one made writable again), so its descriptor and `isFrozen` answer as plain JS does. A
		// non-configurable member cannot: that is the documented limit. Each case closes the front in its run or after
		// it, and compares it with the same steps on a plain value.
		/**
		 * The reads a case answers, as the plain twin reads them.
		 * @param {object} object - The value read.
		 * @param {string|symbol} key - The member the reads answer.
		 * @returns {object} The reads.
		 */
		function reads(object, key) {
			return {
				isExtensible: Object.isExtensible(object),
				isFrozen: Object.isFrozen(object),
				isSealed: Object.isSealed(object),
				keys: Reflect.ownKeys(object).map(String),
				descriptor: JSON.stringify(Object.getOwnPropertyDescriptor(object, key)) ?? "undefined",
				read: object[key],
				has: key in object
			};
		}

		/**
		 * The twin's steps: close the plain value, then define on it what module code defines on the instance's object.
		 * @param {function(object): void} close - The closing on the plain value.
		 * @param {object} desc - The descriptor module code defines.
		 * @returns {object} The plain value and its reads.
		 */
		function twinClosed(close, desc) {
			const plain = close({ x: 1 });
			Object.defineProperty(plain, "x", desc);
			return reads(plain, "x");
		}

		it("a front the run closed takes the accessor module code makes of a configurable member", async () => {
			const api = await load();
			api.data.holder.set("o", { x: 1 });
			const kept = await inOwnTree(api, () => {
				const front = api.data.holder.get("o");
				front.x;
				Object.preventExtensions(front);
				return front;
			});
			expect(
				await api.writer.redefineMember("o", "x", {
					get() {
						return 42;
					},
					configurable: false
				})
			).toBe("ok");
			const plain = twinClosed(Object.preventExtensions, {
				get() {
					return 42;
				},
				configurable: false
			});
			expect(reads(kept, "x")).toEqual(plain);
			expect(kept.x).toBe(42);
		});

		it("a front the host closed after its run takes the accessor module code makes of a configurable member", async () => {
			const api = await load();
			api.data.holder.set("o", { x: 1 });
			const kept = await inOwnTree(api, () => {
				const front = api.data.holder.get("o");
				front.x;
				return front;
			});
			Object.preventExtensions(kept);
			expect(
				await api.writer.redefineMember("o", "x", {
					get() {
						return 42;
					},
					configurable: false
				})
			).toBe("ok");
			const plain = twinClosed(Object.preventExtensions, {
				get() {
					return 42;
				},
				configurable: false
			});
			expect(reads(kept, "x")).toEqual(plain);
			expect(kept.x).toBe(42);
		});

		it("a front the run closed takes the configurable accessor module code makes of a member", async () => {
			const api = await load();
			api.data.holder.set("o", { x: 1 });
			const kept = await inOwnTree(api, () => {
				const front = api.data.holder.get("o");
				front.x;
				Object.preventExtensions(front);
				return front;
			});
			expect(
				await api.writer.redefineMember("o", "x", {
					get() {
						return 42;
					},
					configurable: true
				})
			).toBe("ok");
			const plain = twinClosed(Object.preventExtensions, {
				get() {
					return 42;
				},
				configurable: true
			});
			expect(reads(kept, "x")).toEqual(plain);
			expect(kept.x).toBe(42);
		});

		it("a front the host closed after its run takes the configurable accessor module code makes of a member", async () => {
			const api = await load();
			api.data.holder.set("o", { x: 1 });
			const kept = await inOwnTree(api, () => {
				const front = api.data.holder.get("o");
				front.x;
				return front;
			});
			Object.preventExtensions(kept);
			expect(
				await api.writer.redefineMember("o", "x", {
					get() {
						return 42;
					},
					configurable: true
				})
			).toBe("ok");
			const plain = twinClosed(Object.preventExtensions, {
				get() {
					return 42;
				},
				configurable: true
			});
			expect(reads(kept, "x")).toEqual(plain);
			expect(kept.x).toBe(42);
		});

		it("a front the run closed takes a member module code makes writable again", async () => {
			const api = await load();
			api.data.holder.set("o", { x: 1 });
			const kept = await inOwnTree(api, () => {
				const front = api.data.holder.get("o");
				front.x;
				Object.preventExtensions(front);
				Object.defineProperty(front, "x", { writable: false });
				return front;
			});
			expect(await api.writer.redefineMember("o", "x", { writable: true, value: 5 })).toBe("ok");
			const plain = { x: 1 };
			Object.preventExtensions(plain);
			Object.defineProperty(plain, "x", { writable: false });
			Object.defineProperty(plain, "x", { writable: true, value: 5 });
			expect(reads(kept, "x")).toEqual(reads(plain, "x"));
			expect(kept.x).toBe(5);
		});

		it("a front the host closed after its run takes a member module code makes writable again", async () => {
			const api = await load();
			api.data.holder.set("o", { x: 1 });
			const kept = await inOwnTree(api, () => {
				const front = api.data.holder.get("o");
				front.x;
				return front;
			});
			Object.preventExtensions(kept);
			Object.defineProperty(kept, "x", { writable: false });
			expect(await api.writer.redefineMember("o", "x", { writable: true, value: 5 })).toBe("ok");
			const plain = { x: 1 };
			Object.preventExtensions(plain);
			Object.defineProperty(plain, "x", { writable: false });
			Object.defineProperty(plain, "x", { writable: true, value: 5 });
			expect(reads(kept, "x")).toEqual(reads(plain, "x"));
			expect(kept.x).toBe(5);
		});

		// An element of an array is a member like any other: a held front over a `Map`'s array takes the accessor module
		// code makes of a configurable element as plain JS does. (An array at a path is not one of the host's fronts —
		// the front kinds are the built-ins `HOST_FRONT_KINDS` lists — so its array element is covered on the held front
		// alone.)
		it("a held front over an array the run closed takes the accessor module code makes of a configurable element", async () => {
			const api = await load();
			const kept = await inOwnTree(api, () => {
				const front = api.data.holder.get("arr");
				front[0];
				Object.preventExtensions(front);
				return front;
			});
			expect(
				await api.writer.redefineMember("arr", "0", {
					get() {
						return 42;
					},
					configurable: false
				})
			).toBe("ok");
			const plain = Object.preventExtensions([1, 2]);
			Object.defineProperty(plain, "0", {
				get() {
					return 42;
				},
				configurable: false
			});
			expect(reads(kept, "0")).toEqual(reads(plain, "0"));
			expect(kept[0]).toBe(42);
		});

		it("a held front over an array the host closed after its run takes the accessor module code makes of a configurable element", async () => {
			const api = await load();
			const kept = await inOwnTree(api, () => {
				const front = api.data.holder.get("arr");
				front[0];
				return front;
			});
			Object.preventExtensions(kept);
			expect(
				await api.writer.redefineMember("arr", "0", {
					get() {
						return 42;
					},
					configurable: false
				})
			).toBe("ok");
			const plain = Object.preventExtensions([1, 2]);
			Object.defineProperty(plain, "0", {
				get() {
					return 42;
				},
				configurable: false
			});
			expect(reads(kept, "0")).toEqual(reads(plain, "0"));
			expect(kept[0]).toBe(42);
		});
	}
);
