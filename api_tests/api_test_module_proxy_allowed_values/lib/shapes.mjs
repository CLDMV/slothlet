/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_allowed_values/lib/shapes.mjs
 *	@Date: 2026-12-19T20:19:13-08:00 (1797740353)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T20:28:54-08:00 (1797740934)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module Proxies the rows read, each made fresh by its maker, so a plain-JS twin of a node is the same
 * Proxy built again.
 * @module api_test_module_proxy_allowed_values.lib.shapes
 */

/**
 * How many times each node's `v` was read through its `get` trap, by the node's name.
 * @type {Object<string, number>}
 */
export const counts = { __proto__: null };

/**
 * (a) A target holding `v`, `o` and `f`, under a `get` trap that answers its own values for them.
 * @returns {{proxy: object, count: function(): number}} The Proxy and the count of its `v` reads.
 */
function a() {
	let count = 0;
	const target = {
		v: 1,
		o: { deep: { x: "target" } },
		f() {
			return "tcall";
		}
	};
	const o = { deep: { x: "get" } };
	const f = () => "fcall";
	const proxy = new Proxy(target, {
		get(t, key, receiver) {
			if (key === "v") return (count++, 42);
			if (key === "o") return o;
			if (key === "f") return f;
			return Reflect.get(t, key, receiver);
		}
	});
	return { proxy, count: () => count };
}

/**
 * (b) An empty target whose `ownKeys` lists `v`, `o` and `f`, and whose `getOwnPropertyDescriptor` answers other values than
 * its `get` does.
 * @returns {{proxy: object, count: function(): number}} The Proxy and the count of its `v` reads.
 */
function b() {
	let count = 0;
	const got = { o: { deep: { x: "get" } }, f: () => "fcall" };
	const described = { v: -1, o: { deep: { x: "descriptor" } }, f: () => "dcall" };
	const proxy = new Proxy(
		{},
		{
			ownKeys: () => ["v", "o", "f"],
			getOwnPropertyDescriptor: (t, key) =>
				key in described ? { value: described[key], writable: true, enumerable: true, configurable: true } : undefined,
			get(t, key, receiver) {
				if (key === "v") return (count++, 42);
				if (key in got) return got[key];
				return Reflect.get(t, key, receiver);
			}
		}
	);
	return { proxy, count: () => count };
}

/**
 * (c) A target holding `v`, `o` and `f`, under a `get` trap that answers a fresh object and a fresh function on every read,
 * and other values than the target holds.
 * @returns {{proxy: object, count: function(): number}} The Proxy and the count of its `v` reads.
 */
function c() {
	let count = 0;
	const target = { v: 0, o: { deep: { x: "target" } }, f: () => "tcall" };
	const proxy = new Proxy(target, {
		get(t, key, receiver) {
			if (key === "v") return (count++, 1);
			if (key === "o") return { deep: { x: "get" } };
			if (key === "f") return () => "fcall";
			return Reflect.get(t, key, receiver);
		}
	});
	return { proxy, count: () => count };
}

/**
 * The class whose instance (d) stands behind a Proxy.
 */
class K {
	v = 1;
	o = { deep: { x: "target" } };
	/**
	 * A method of the class.
	 * @returns {string} "tcall".
	 */
	f() {
		return "tcall";
	}
}

/**
 * (d) A class instance under a `get` trap that answers its own values for `v`, `o` and `f`.
 * @returns {{proxy: object, count: function(): number}} The Proxy and the count of its `v` reads.
 */
function d() {
	let count = 0;
	const o = { deep: { x: "get" } };
	const f = () => "fcall";
	const proxy = new Proxy(new K(), {
		get(t, key, receiver) {
			if (key === "v") return (count++, 7);
			if (key === "o") return o;
			if (key === "f") return f;
			return Reflect.get(t, key, receiver);
		}
	});
	return { proxy, count: () => count };
}

/**
 * The makers, by shape.
 * @type {Object<string, function(): {proxy: object, count: function(): number}>}
 */
export const makers = { a, b, c, d };

/**
 * Make the Proxy of a shape for the node of the name, recording its `v` reads in {@link counts}.
 * @param {string} shape - A key of {@link makers}.
 * @param {string} name - The node's name.
 * @returns {object} The Proxy.
 */
export function node(shape, name) {
	const made = makers[shape]();
	counts[name] = 0;
	Object.defineProperty(counts, name, { get: made.count, enumerable: true, configurable: true });
	return made.proxy;
}
