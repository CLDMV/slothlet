/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_allowed_values/lib/shapes.mjs
 *	@Date: 2026-12-19T20:19:13-08:00 (1797740353)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T19:04:26-08:00 (1797822266)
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
 * (e) A function holding `v`, `o` and `f`, under a `get` trap that answers its own values for them: a module's own Proxy
 * that is callable.
 * @returns {{proxy: Function, count: function(): number}} The Proxy and the count of its `v` reads.
 */
function e() {
	let count = 0;
	const target = Object.assign(() => "pcall", {
		v: 1,
		o: { deep: { x: "target" } },
		f() {
			return "tcall";
		}
	});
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
 * (g) A function holding only `v`, under a `get` trap that answers `v`, `o` and `f`: a callable module Proxy whose `o` and
 * `f` only its `get` trap holds.
 * @returns {{proxy: Function, count: function(): number}} The Proxy and the count of its `v` reads.
 */
function g() {
	let count = 0;
	const target = Object.assign(() => "pcall", { v: 1 });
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
 * (h) A target holding `v` and `o`, under a `get` trap that answers `o` as a fresh Proxy on every read, itself holding a
 * `v` its own `get` trap counts with the node's.
 * @returns {{proxy: object, count: function(): number}} The Proxy and the count of its `v` reads, its `o`'s included.
 */
function h() {
	let count = 0;
	const target = { v: 0, o: { v: 0, deep: { x: "target" } } };
	const proxy = new Proxy(target, {
		get(t, key, receiver) {
			if (key === "v") return (count++, 3);
			if (key === "o")
				return new Proxy(
					{ v: 0, deep: { x: "get" } },
					{
						get(inner, innerKey, innerReceiver) {
							if (innerKey === "v") return (count++, 4);
							return Reflect.get(inner, innerKey, innerReceiver);
						}
					}
				);
			return Reflect.get(t, key, receiver);
		}
	});
	return { proxy, count: () => count };
}

/**
 * (i) A target whose `v` is a getter, under a `get` trap that reads every member through the target with the Proxy's
 * receiver: the getter counts its runs.
 * @returns {{proxy: object, count: function(): number}} The Proxy and the count of its `v` reads.
 */
function i() {
	let count = 0;
	const target = {
		get v() {
			count++;
			return 5;
		},
		o: { deep: { x: "get" } },
		f() {
			return "fcall";
		}
	};
	const proxy = new Proxy(target, {
		get(t, key, receiver) {
			return Reflect.get(t, key, receiver);
		}
	});
	return { proxy, count: () => count };
}

/**
 * (j) A target holding `v`, `w` and `x`, under a `get` trap that answers each of them as a fresh Proxy over an object holding
 * the target's value, and counts every read of the three (counted as `v` reads).
 * @returns {{proxy: object, count: function(): number}} The Proxy and the count of its reads of `v`, `w` and `x`.
 */
function j() {
	let count = 0;
	const target = { v: 1, w: 2, x: 3 };
	const proxy = new Proxy(target, {
		get(t, key, receiver) {
			if (Object.hasOwn(t, key))
				return (count++, new Proxy({ value: t[key] }, { get: (it, ik, ir) => (count++, Reflect.get(it, ik, ir)) }));
			return Reflect.get(t, key, receiver);
		}
	});
	return { proxy, count: () => count };
}

/**
 * The makers, by shape.
 * @type {Object<string, function(): {proxy: object, count: function(): number}>}
 */
export const makers = { a, b, c, d, e, g, h, i, j };

/**
 * Whether the `ps` Proxy answers `m` as a primitive and as an object on alternate reads. It is armed by the
 * serialization rows that hold the alternation to plain JS (module-proxy-allowed-reader-values), which call
 * {@link armSwitching} before they build the api; every other reader — the api-structures sweep among them —
 * sees it answer the primitive, so the member's shape is its own on every load.
 * @type {symbol}
 * @private
 */
const SWITCHING_KEY = Symbol.for("slothlet.test.module-proxy-allowed-values.switching");

/**
 * Arm the `ps` Proxy's alternation for the api instances this process builds after the call: the instance's
 * copy of this module reaches the same flag through the registered symbol, whether slothlet loaded its own
 * instance of the file or not. The row that arms it disarms it in its own `finally` ({@link disarmSwitching}).
 * @returns {void}
 */
export function armSwitching() {
	(globalThis[SWITCHING_KEY] ??= { alternate: false }).alternate = true;
}

/**
 * Disarm the `ps` Proxy's alternation, so every reader after the row that armed it sees it answer the
 * primitive again.
 * @returns {void}
 */
export function disarmSwitching() {
	const flag = globalThis[SWITCHING_KEY];
	if (flag !== undefined) flag.alternate = false;
}

/**
 * A Proxy whose `get` trap answers `m` as a primitive, and as an object holding `secret` on alternate reads once
 * {@link armSwitching} has run: a serializer that decides what to leave out on one read and writes another lets
 * `secret` through.
 * @returns {object} The Proxy.
 */
export function switching() {
	let reads = 0;
	return new Proxy(
		{ m: 0 },
		{
			get(t, key, receiver) {
				if (key === "m") {
					if (!(globalThis[SWITCHING_KEY] ??= { alternate: false }).alternate) return 1;
					return reads++ % 2 === 0 ? 1 : { secret: "s", ok: 1 };
				}
				return Reflect.get(t, key, receiver);
			}
		}
	);
}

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
