/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2093_proxy_kept_members/mk.mjs
 *	@Date: 2026-12-23T08:45:10-08:00 (1798044310)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T08:45:10-08:00 (1798044310)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module Proxies the rows read through (#2093): each runs every trap its target has, passes it on as
 * the language does, and calls the callback a row set for the trap it names, once, while that trap runs.
 * @module api_test_2093_proxy_kept_members/mk
 */

/** What a row sets: the trap to hook, the function to call during it, and whether one is running. */
export const HOOK = (globalThis.PROXY_KEPT_HOOK ??= { trap: null, run: null, running: false });

const TRAPS = [
	"get",
	"set",
	"has",
	"deleteProperty",
	"ownKeys",
	"getOwnPropertyDescriptor",
	"defineProperty",
	"getPrototypeOf",
	"setPrototypeOf",
	"isExtensible",
	"preventExtensions"
];

/**
 * A Proxy over a target that runs the language's own trap for each ask, calling the row's hook first when it names
 * that trap.
 * @param {object} target - The target.
 * @param {Record<string, Function>} [over] - Traps that answer instead of the language's.
 * @returns {Proxy} The Proxy.
 */
export const mk = (target, over = {}) => {
	const handler = {};
	for (const trap of TRAPS) {
		handler[trap] = (...asked) => {
			if (HOOK.run !== null && !HOOK.running && HOOK.trap === trap) {
				HOOK.running = true;
				try {
					HOOK.run();
				} finally {
					HOOK.running = false;
				}
			}
			return over[trap] ? over[trap](...asked) : Reflect[trap](...asked);
		};
	}
	return new Proxy(target, handler);
};

/** What a row's callback sets to run code inside a `toJSON` call and an inspect hook of the Proxy that holds them. */
export const HOLD = (globalThis.PROXY_KEPT_HOLD ??= { toJSON: null, inspect: null });

/**
 * The members the rows read.
 * @returns {object} A new target.
 */
export const obj = () => ({
	a: 1,
	box: { s: "SECRET" },
	_priv: 2,
	f() {
		return "f";
	}
});

/**
 * A target that holds a `toJSON` and an inspect hook, which call what a row set while they run.
 * @returns {object} A new target.
 */
export const holder = () => ({
	a: 1,
	toJSON() {
		HOLD.toJSON?.();
		return { a: 1 };
	},
	[Symbol.for("nodejs.util.inspect.custom")]() {
		HOLD.inspect?.();
		return "held";
	}
});

/**
 * A Proxy over an empty object that answers reads and `has` from a table of its own: a member set through it lands on the
 * target and is read back as nothing.
 * @returns {Proxy} The Proxy.
 */
export const virtual = () => {
	const table = { v: 1 };
	return mk({}, { get: (_target, key) => (key in table ? table[key] : undefined), has: (_target, key) => key in table });
};
