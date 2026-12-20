/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_json/lib/shapes.mjs
 *	@Date: 2026-12-19T23:57:17-08:00 (1797753437)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T00:30:28-08:00 (1797755428)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module Proxies the JSON suite serializes, each built fresh by its maker, so a test builds the same
 * Proxy again as its plain-JS twin. `counts` holds the reads each node's `get` trap made, by node and key.
 * @module api_test_module_proxy_json.lib.shapes
 */

/**
 * The reads each node's `get` trap made, by node name and then by key.
 * @type {Object<string, Object<string, number>>}
 */
export const counts = {};

/**
 * A `get` trap that counts each string key it reads into `tally`.
 * @param {Object<string, number>} tally - Where the reads are counted.
 * @param {function(object, string, object): *} [answer] - What the trap answers, `Reflect.get` when absent.
 * @returns {ProxyHandler<object>} The handler.
 */
function counting(tally, answer = (target, key, receiver) => Reflect.get(target, key, receiver)) {
	return {
		get(target, key, receiver) {
			if (typeof key === "string") tally[key] = (tally[key] ?? 0) + 1;
			return answer(target, key, receiver);
		}
	};
}

/**
 * Members with a `toJSON` of every kind `JSON.stringify` treats apart: a function's own, one answering a date, a boxed
 * primitive, a map or an object with a `toJSON` of its own, one using its key, on an array element and deeper down.
 * @returns {object} The Proxy.
 */
export function tojson() {
	const fj = function fj() {};
	fj.toJSON = () => "F";
	const fk = function fk() {};
	fk.toJSON = (key) => `fk:${key}`;
	return new Proxy(
		{
			v: 1,
			fj,
			dj: { toJSON: () => new Date(0) },
			kj: { toJSON: (key) => `k:${key}` },
			arr: [1, { toJSON: (key) => `e:${key}` }, fk, { toJSON: () => [new Date(0), 2] }, { toJSON: () => new Date(0) }],
			nest: { inner: { toJSON: () => ({ z: 1, toJSON: () => "twice" }) }, deeper: { kj: { toJSON: (key) => `n:${key}` } } },
			bx: { toJSON: () => new Number(5) },
			bs: { toJSON: () => new String("s") },
			bb: { toJSON: () => new Boolean(false) },
			bk: { toJSON: () => Object(Symbol("q")) },
			dt: new Date(0),
			rx: /x/g,
			rm: { toJSON: () => new Map([[1, 2]]) },
			fn() {}
		},
		{}
	);
}

/**
 * A Proxy whose `c` is the Proxy itself, between `a` and `z`, counting its reads into `tally`.
 * @param {Object<string, number>} tally - Where the reads are counted.
 * @returns {object} The Proxy.
 */
export function cycle(tally) {
	return new Proxy(
		{ a: 1, c: null, z: 2 },
		counting(tally, (target, key, receiver) => (key === "c" ? receiver : Reflect.get(target, key, receiver)))
	);
}

/**
 * A Proxy holding a BigInt at `b`, between `a` and `z`, deeper in `d`, counting its reads into `tally`.
 * @param {Object<string, number>} tally - Where the reads are counted.
 * @returns {object} The Proxy.
 */
export function bigint(tally) {
	return new Proxy({ a: 1, b: 10n, z: 2, d: { y: 3 } }, counting(tally));
}

/**
 * A Proxy over an object holding `o.deep.x`, counting its reads into `tally`.
 * @param {Object<string, number>} tally - Where the reads are counted.
 * @returns {object} The Proxy.
 */
export function held(tally = {}) {
	return new Proxy({ o: { deep: { x: "X" } } }, counting(tally));
}

/**
 * The node built from a maker, counting into `counts[name]` where the maker counts.
 * @param {string} maker - A maker's name.
 * @param {string} name - The node's name.
 * @returns {object} The Proxy.
 */
export function node(maker, name) {
	counts[name] = {};
	return { tojson, cycle, bigint, held }[maker](counts[name]);
}
