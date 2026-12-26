/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_release/proxy-data/holder/deep/proxy.mjs
 *	@Date: 2026-12-06T00:00:00-08:00 (1796544000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T00:00:00-08:00 (1796544000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * @fileoverview A data export that is a user Proxy, whose ownKeys and getOwnPropertyDescriptor traps count their
 * calls in a counter the tests read (#1041). A reload that steps through the data a wrapper holds — the way a
 * runtime write leaves it, raw on the node that took it — runs these traps; a reload that only steps through
 * wrappers does not.
 */

/**
 * The trap counters. Read off `globalThis` at the module's evaluation, so every re-import the reloads make writes
 * into the object the test put there before it loaded the api.
 * @type {{ownKeys: number, descriptor: number}}
 */
const counts = (globalThis.__s1041ProxyTraps ??= { ownKeys: 0, descriptor: 0 });

/**
 * Store the Proxy as a runtime write through the api: a write leaves its value raw on the node that took it, so a
 * reload's tree walk meets it as a plain container — and runs its traps when it steps through the data a wrapper
 * holds.
 * @returns {string} `"done"`.
 * @example
 * hold(); // "done"
 */
export function hold() {
	self.holder.deep.held = data;
	return "done";
}

/**
 * The counted Proxy.
 * @type {{a: number, b: number}}
 */
export const data = new Proxy(
	{ a: 1, b: 2 },
	{
		ownKeys(target) {
			counts.ownKeys++;
			return Reflect.ownKeys(target);
		},
		getOwnPropertyDescriptor(target, key) {
			counts.descriptor++;
			return Reflect.getOwnPropertyDescriptor(target, key);
		},
		get(target, key, receiver) {
			return Reflect.get(target, key, receiver);
		},
		has(target, key) {
			return Reflect.has(target, key);
		}
	}
);
