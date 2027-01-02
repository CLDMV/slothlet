/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_deleted_setter/lib/values.mjs
 *	@Date: 2026-12-22T00:00:00-08:00 (1797926400)
 *	@Author: Shinrai
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T19:48:23-08:00 (1797997703)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The values the `data` module exports, made fresh on each call: a plain-JS twin of them that the tests
 * run the same code on to get the expected answers.
 */

/**
 * Make a fresh set of the module's values.
 *
 * `del` holds an accessor its file deletes while it loads. `replaced` holds one its file replaces while it loads: the
 * setter that answers a write is the second one. `late` and `lateReplaced` hold accessors that are still there when the
 * api is built; the module's `takeDown()` deletes the one and replaces the other, the way a call into the file during a
 * run does it. `ga` holds a get-and-set accessor its file deletes while it loads, and `lateGa` one still there when the
 * api is built that the teardown deletes — the nested-run rows write both kinds (#1823). `keep` holds the accessor a
 * runtime define copies onto another node, whose setter stores on the object it closes over (#1823).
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

	return { del, replaced, late, lateReplaced, ga, lateGa, keep };
}

/**
 * The module's own teardown: the accessors that answer writes go away, the way a call into the file makes them go away.
 * @param {object} values - The values.
 * @returns {void}
 */
export function takeDown(values) {
	delete values.late.gone;
	delete values.lateGa.acc;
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
		keepStore: values.keep.store
	};
}
