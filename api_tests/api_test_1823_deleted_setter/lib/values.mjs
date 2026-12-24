/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_deleted_setter/lib/values.mjs
 *	@Date: 2026-12-22T19:31:52-08:00 (1797996712)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T23:34:15-08:00 (1798011255)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The values the `data` module exports, made fresh on each call: a plain-JS twin of them that the tests
 * run the same code on to get the expected answers.
 */

/** The key of the accessor `symTrap` holds. */
export const SYM_KEY = Symbol.for("slothlet.1823.symbol");

/**
 * Make a fresh set of the module's values.
 *
 * `del` holds an accessor its file deletes while it loads. `replaced` holds one its file replaces while it loads: the
 * setter that answers a write is the second one. `late` and `lateReplaced` hold accessors that are still there when the
 * api is built; the module's `takeDown()` deletes the one and replaces the other, the way a call into the file during a
 * run does it. `ga` holds a get-and-set accessor its file deletes while it loads, and `lateGa` one still there when the
 * api is built that the teardown deletes — the get-and-set kinds the module-write rows use (#1823). `lateGo` holds a
 * getter-only one still there when the api is built, which the teardown deletes. `trap` and `trapReplaced` hold
 * setters that throw: the teardown deletes the first, and replaces the second with a setter that does not, so a write
 * shows which setter answered it by whether it throws. `keep` holds the accessor a runtime define copies onto another
 * node, whose setter stores on the object it closes over (#1823). `symTrap` holds a throwing setter under a symbol key,
 * which the teardown deletes.
 *
 * @returns {object} The values.
 */
export function makeValues() {
	const del = { store: 1 };
	Object.defineProperty(del, "gone", {
		set(value) {
			del.store = value;
		},
		enumerable: true,
		configurable: true
	});
	delete del.gone;

	const replaced = { store: 1 };
	Object.defineProperty(replaced, "moved", {
		set(value) {
			replaced.store = value * 10;
		},
		enumerable: true,
		configurable: true
	});
	Object.defineProperty(replaced, "moved", {
		set(value) {
			replaced.store = value;
		},
		enumerable: true,
		configurable: true
	});

	const late = { store: 1 };
	Object.defineProperty(late, "gone", {
		set(value) {
			late.store = value;
		},
		enumerable: true,
		configurable: true
	});

	const lateReplaced = { store: 1 };
	Object.defineProperty(lateReplaced, "moved", {
		set(value) {
			lateReplaced.store = value * 10;
		},
		enumerable: true,
		configurable: true
	});

	const ga = { store: 1 };
	Object.defineProperty(ga, "acc", {
		get() {
			return ga.store;
		},
		set(value) {
			ga.store = value;
		},
		enumerable: true,
		configurable: true
	});
	delete ga.acc;

	const lateGa = { store: 1 };
	Object.defineProperty(lateGa, "acc", {
		get() {
			return lateGa.store;
		},
		set(value) {
			lateGa.store = value;
		},
		enumerable: true,
		configurable: true
	});

	const lateGo = { store: 1 };
	Object.defineProperty(lateGo, "acc", {
		get() {
			return lateGo.store;
		},
		enumerable: true,
		configurable: true
	});

	const trap = { store: 1 };
	Object.defineProperty(trap, "acc", {
		get() {
			return trap.store;
		},
		set() {
			throw new Error("the setter from the start ran");
		},
		enumerable: true,
		configurable: true
	});

	const trapReplaced = { store: 1 };
	Object.defineProperty(trapReplaced, "moved", {
		set() {
			throw new Error("the setter from the start ran");
		},
		enumerable: true,
		configurable: true
	});

	const symTrap = { store: 1 };
	Object.defineProperty(symTrap, SYM_KEY, {
		get() {
			return symTrap.store;
		},
		set() {
			throw new Error("the setter from the start ran");
		},
		enumerable: true,
		configurable: true
	});

	const keep = { store: 1 };
	Object.defineProperty(keep, "acc", {
		get() {
			return keep.store;
		},
		set(value) {
			keep.store = value;
		},
		enumerable: true,
		configurable: true
	});

	return { del, replaced, late, lateReplaced, ga, lateGa, lateGo, trap, trapReplaced, symTrap, keep };
}

/**
 * The module's own teardown: the accessors that answer writes go away, the way a call into the file makes them go away.
 * @param {object} values - The values.
 * @returns {void}
 */
export function takeDown(values) {
	delete values.late.gone;
	delete values.lateGa.acc;
	delete values.lateGo.acc;
	delete values.trap.acc;
	delete values.symTrap[SYM_KEY];
	Object.defineProperty(values.trapReplaced, "moved", {
		set(value) {
			values.trapReplaced.store = value;
		},
		enumerable: true,
		configurable: true
	});
	Object.defineProperty(values.lateReplaced, "moved", {
		set(value) {
			values.lateReplaced.store = value;
		},
		enumerable: true,
		configurable: true
	});
}

/**
 * What the module's own values hold, as plain data.
 * @param {object} values - The values.
 * @returns {object} Their state.
 */
export function stateOf(values) {
	return {
		delStore: values.del.store,
		delKeys: Object.keys(values.del).join(","),
		replacedStore: values.replaced.store,
		lateStore: values.late.store,
		lateKeys: Object.keys(values.late).join(","),
		lateReplacedStore: values.lateReplaced.store,
		lateReplacedKeys: Object.keys(values.lateReplaced).join(","),
		gaStore: values.ga.store,
		gaKeys: Object.keys(values.ga).join(","),
		lateGaStore: values.lateGa.store,
		lateGaKeys: Object.keys(values.lateGa).join(","),
		lateGoStore: values.lateGo.store,
		lateGoKeys: Object.keys(values.lateGo).join(","),
		keepStore: values.keep.store,
		trapStore: values.trap.store,
		trapReplacedStore: values.trapReplaced.store,
		symTrapStore: values.symTrap.store
	};
}

/**
 * Make a fresh function that holds accessors as members, and the teardown that deletes and replaces them: `trap` holds
 * a get-and-set accessor whose setter throws, which the teardown deletes; `trapReplaced` holds a setter that throws,
 * which the teardown replaces with one that stores what it is given.
 * @returns {{fx: Function, state: object, takeDown: function(): void}} The function, its state and its teardown.
 */
export function makeFx() {
	const state = { trap: 1, trapReplaced: 1 };
	const fx = function fx() {
		return "fx";
	};
	Object.defineProperty(fx, "trap", {
		get() {
			return state.trap;
		},
		set() {
			throw new Error("the setter from the start ran");
		},
		enumerable: true,
		configurable: true
	});
	Object.defineProperty(fx, "trapReplaced", {
		set() {
			throw new Error("the setter from the start ran");
		},
		enumerable: true,
		configurable: true
	});
	const takeDown = () => {
		delete fx.trap;
		Object.defineProperty(fx, "trapReplaced", {
			set(value) {
				state.trapReplaced = value;
			},
			enumerable: true,
			configurable: true
		});
	};
	return { fx, state, takeDown };
}
