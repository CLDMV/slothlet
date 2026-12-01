/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_brand_function_keys/lib/steps.mjs
 *	@Date: 2026-12-01T08:12:36-08:00 (1796141556)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T08:26:50-08:00 (1796142410)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Plain tables for the function-key suite: classes extending `Map`, `Set`, `WeakMap` and `WeakSet`, and
 * steps that use a function as a key, a member or a value, through the member path (`x.set(fn, 1)`) and as brand calls
 * (`Map.prototype.set.call(x, fn, 1)`). A function passed to `set`, `has`, `get`, `delete`, `add` or `getOrInsert` is a
 * key or a value, never a callback; the steps also cover the members that do call back (`forEach`,
 * `getOrInsertComputed`). The same functions run on plain classes (the twin) and on what slothlet hands out.
 * @module api_test_brand_function_keys.lib.steps
 */

/**
 * Run `fn` and report its answer, or the kind of error it threw.
 * @param {function(): *} fn - The step.
 * @returns {{value: *}|{threw: string}} The outcome.
 */
export function outcome(fn) {
	try {
		return { value: fn() };
	} catch (error) {
		return { threw: error instanceof TypeError ? "TypeError" : String(error?.code ?? error?.name ?? typeof error) };
	}
}

/**
 * Fresh classes extending the keyed collections.
 * @returns {Record<string, Function>} The classes.
 */
export function makeClasses() {
	class Box extends Map {}
	class SecretBox extends Map {
		#hidden = 3;
		/**
		 * @returns {number} The private field.
		 */
		secret() {
			return this.#hidden;
		}
	}
	class Bag extends Set {}
	class WeakBox extends WeakMap {}
	class WeakBag extends WeakSet {}
	return { Box, SecretBox, Bag, WeakBox, WeakBag };
}

/** Whether the running Node has the upsert members. */
const UPSERT = typeof Map.prototype.getOrInsertComputed === "function";

/**
 * Steps for a class extending `Map` (or `WeakMap`, `weak` true). Each step makes its own function and runs on a fresh
 * instance; it answers plain data (booleans, numbers), so the twin's answers compare directly.
 * @param {object} proto - `Map.prototype` or `WeakMap.prototype`.
 * @param {boolean} weak - Whether the class is a weak one (no iteration).
 * @returns {Array<[string, function(object): *]>} The steps.
 */
function keyedSteps(proto, weak) {
	const steps = [
		[
			"member set and has a function key",
			(x) => {
				const fn = function key() {};
				x.set(fn, 1);
				return [x.has(fn), x.get(fn)];
			}
		],
		[
			"brand set and has a function key",
			(x) => {
				const fn = function key() {};
				proto.set.call(x, fn, 1);
				return [proto.has.call(x, fn), proto.get.call(x, fn)];
			}
		],
		[
			"member set, brand has",
			(x) => {
				const fn = function key() {};
				x.set(fn, 1);
				return [proto.has.call(x, fn), proto.get.call(x, fn)];
			}
		],
		[
			"brand set, member has",
			(x) => {
				const fn = function key() {};
				proto.set.call(x, fn, 1);
				return [x.has(fn), x.get(fn)];
			}
		],
		[
			"brand delete of a function key",
			(x) => {
				const fn = function key() {};
				proto.set.call(x, fn, 1);
				return [proto.delete.call(x, fn), proto.has.call(x, fn)];
			}
		],
		[
			"member get of a function value",
			(x) => {
				const fn = function value() {};
				const key = {};
				x.set(key, fn);
				return x.get(key) === fn;
			}
		],
		[
			"brand get of a function value",
			(x) => {
				const fn = function value() {};
				const key = {};
				proto.set.call(x, key, fn);
				return proto.get.call(x, key) === fn;
			}
		],
		[
			"brand set returns the instance",
			(x) => {
				const fn = function key() {};
				return proto.set.call(x, fn, 1) === x;
			}
		]
	];
	if (UPSERT) {
		steps.push(
			[
				"brand getOrInsert with a function value",
				(x) => {
					const fn = function value() {};
					const key = {};
					return [proto.getOrInsert.call(x, key, fn) === fn, proto.get.call(x, key) === fn];
				}
			],
			[
				"brand getOrInsertComputed calls back with the key",
				(x) => {
					const key = function key() {};
					let seen = null;
					const made = proto.getOrInsertComputed.call(x, key, (k) => {
						seen = k === key;
						return 5;
					});
					return [made, seen, proto.has.call(x, key)];
				}
			]
		);
	}
	if (!weak) {
		steps.push(
			[
				"brand forEach hands its callback the value, the key and the instance",
				(x) => {
					const fn = function value() {};
					proto.set.call(x, "k", fn);
					const seen = [];
					proto.forEach.call(x, (v, k, m) => seen.push([v === fn, k, m === x]));
					return seen;
				}
			],
			[
				"brand forEach runs its callback with the this given",
				(x) => {
					const marker = {};
					proto.set.call(x, "k", 1);
					let same = null;
					proto.forEach.call(
						x,
						function () {
							same = this === marker;
						},
						marker
					);
					return same;
				}
			],
			[
				"brand keys yield the function key",
				(x) => {
					const fn = function key() {};
					proto.set.call(x, fn, 1);
					return [...proto.keys.call(x)][0] === fn;
				}
			]
		);
	}
	return steps;
}

/**
 * Steps for a class extending `Set` (or `WeakSet`, `weak` true).
 * @param {object} proto - `Set.prototype` or `WeakSet.prototype`.
 * @param {boolean} weak - Whether the class is a weak one.
 * @returns {Array<[string, function(object): *]>} The steps.
 */
function memberSteps(proto, weak) {
	const steps = [
		[
			"member add and has a function",
			(x) => {
				const fn = function member() {};
				x.add(fn);
				return x.has(fn);
			}
		],
		[
			"brand add and has a function",
			(x) => {
				const fn = function member() {};
				proto.add.call(x, fn);
				return proto.has.call(x, fn);
			}
		],
		[
			"member add, brand has",
			(x) => {
				const fn = function member() {};
				x.add(fn);
				return proto.has.call(x, fn);
			}
		],
		[
			"brand delete of a function",
			(x) => {
				const fn = function member() {};
				proto.add.call(x, fn);
				return [proto.delete.call(x, fn), proto.has.call(x, fn)];
			}
		]
	];
	if (!weak) {
		steps.push([
			"brand forEach hands its callback the function and the instance",
			(x) => {
				const fn = function member() {};
				proto.add.call(x, fn);
				const seen = [];
				proto.forEach.call(x, (v, k, s) => seen.push([v === fn, k === fn, s === x]));
				return seen;
			}
		]);
	}
	return steps;
}

/**
 * Per class: how an instance is made and the steps run on it.
 * @type {Array<{id: string, cls: string, steps: Array<[string, function(object): *]>}>}
 */
export const ROWS = [
	{ id: "map", cls: "Box", steps: keyedSteps(Map.prototype, false) },
	{ id: "map with #private fields", cls: "SecretBox", steps: keyedSteps(Map.prototype, false) },
	{ id: "set", cls: "Bag", steps: memberSteps(Set.prototype, false) },
	{ id: "weak map", cls: "WeakBox", steps: keyedSteps(WeakMap.prototype, true) },
	{ id: "weak set", cls: "WeakBag", steps: memberSteps(WeakSet.prototype, true) }
];

/**
 * Run every step on a fresh instance of its class.
 * @param {Record<string, Function>} classes - The classes, plain or as slothlet hands them out.
 * @returns {Record<string, Record<string, object>>} Per row, each step's outcome.
 */
export function runSteps(classes) {
	const seen = {};
	for (const row of ROWS) {
		const C = classes[row.cls];
		const steps = {};
		for (const [name, step] of row.steps) steps[name] = outcome(() => step(new C()));
		seen[row.id] = steps;
	}
	return seen;
}
