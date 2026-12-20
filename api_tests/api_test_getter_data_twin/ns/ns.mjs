/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_data_twin/ns/ns.mjs
 *	@Date: 2026-12-19T13:34:00-08:00 (1797716040)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T16:59:42-08:00 (1797728382)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Pairs of values of the same shape: each stored as a data member `d<Shape>` and answered by a getter
 * `n<Shape>`. A getter answers the same value on every read, so a change through it is seen on the next read as a
 * change to the data member is. The shapes: a plain object (`d` / `n`), a deep-frozen object, an array, a `Map`, a
 * Proxy, an instance of a class, a function with members, and a class.
 * @module api_tests/api_test_getter_data_twin/ns/ns
 */

/**
 * An object of the twins' shape: a string, a function, and a nested object holding the same.
 * @returns {object} The object.
 */
const shape = () => ({
	s: "value",
	fn() {
		return 1;
	},
	inner: {
		t: "deep",
		g() {
			return 2;
		}
	}
});

/**
 * Freeze a value and everything it holds.
 * @param {object} value - The value.
 * @returns {object} The value, frozen.
 */
const deepFreeze = (value) => {
	for (const key of Reflect.ownKeys(value)) {
		const member = value[key];
		if (member !== null && (typeof member === "object" || typeof member === "function") && !Object.isFrozen(member)) deepFreeze(member);
	}
	return Object.freeze(value);
};

/** A class whose instances hold the twins' shape: `s` and `inner` of their own, `fn` on the prototype. */
class Thing {
	constructor() {
		this.s = "value";
		this.inner = {
			t: "deep",
			g() {
				return 2;
			}
		};
	}

	fn() {
		return 1;
	}
}

/**
 * A function holding members of its own: `s` and `inner`, beside its `prototype`, `name` and `length`.
 * @returns {Function} The function.
 */
const withMembers = () => {
	const fn = function shaped(a) {
		return a === undefined ? 1 : a;
	};
	fn.s = "value";
	fn.inner = { t: "deep" };
	return fn;
};

/**
 * A class with a static member and a method.
 * @returns {Function} The class.
 */
const aClass = () =>
	class Klass {
		static s = "value";

		m() {
			return 3;
		}
	};

/**
 * One value of each shape, by shape name.
 * @returns {Record<string, unknown>} The values.
 */
const values = () => ({
	"": shape(),
	Frozen: deepFreeze(shape()),
	Arr: ["value", { t: "deep" }],
	Map: new Map([["s", "value"]]),
	Proxy: new Proxy(shape(), {}),
	Inst: new Thing(),
	Func: withMembers(),
	Class: aClass()
});

/** The values the data members hold. */
const stored = values();

/** The values the getters answer. */
const held = values();

/** The default export: each shape as the data member `d<Shape>` and the getter `n<Shape>`. */
const twins = {};
for (const name of Object.keys(stored)) {
	twins[`d${name}`] = stored[name];
	Object.defineProperty(twins, `n${name}`, {
		get() {
			return held[name];
		},
		enumerable: true,
		configurable: true
	});
}

export default twins;
