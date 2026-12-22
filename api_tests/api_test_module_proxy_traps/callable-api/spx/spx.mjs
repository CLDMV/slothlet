/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_traps/callable-api/spx/spx.mjs
 *	@Date: 2026-12-20T20:00:46-08:00 (1797825646)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T21:52:13-08:00 (1797832333)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A module's own Proxy over a function as the self-named default, with a named export beside it, so the node's value
 * is the composition layer over the Proxy a write through it is routed from. Its `set` and `getPrototypeOf` traps say
 * who ran them (`metadata.self()` and `metadata.caller()`) and what a write handed them, so a routed write is seen to
 * run as the module, with the value the writer wrote handed to it.
 * @module api_test_module_proxy_traps.api.spx.spx
 */
import { self } from "@cldmv/slothlet/runtime";

const calls = ((globalThis.__trapCalls ??= {})["spx"] ??= []);

/**
 * Who the running code is, as the module sees itself: its own path, and the caller's, or the error's code where
 * there is no context to name one.
 * @returns {{self: string|null, caller: string|null}} The identities.
 */
const who = () => {
	try {
		const me = self.slothlet.metadata.self();
		const caller = self.slothlet.metadata.caller();
		return { self: me.path.join("."), caller: caller?.path?.join(".") ?? null };
	} catch (error) {
		return { self: error.code ?? error.constructor.name, caller: null };
	}
};

const handler = {};
for (const trap of ["set", "defineProperty", "getPrototypeOf"])
	handler[trap] = (...args) => {
		if (trap === "set") {
			calls.push(`set:${String(args[1])}`);
			calls.push(`set-value:${JSON.stringify(args[2])}`);
			calls.push(`set-who:${JSON.stringify(who())}`);
		} else if (trap === "defineProperty") {
			calls.push(`defineProperty:${String(args[1])}`);
			calls.push(`define-who:${JSON.stringify(who())}`);
		} else {
			calls.push("getPrototypeOf");
			calls.push(`proto-who:${JSON.stringify(who())}`);
		}
		return Reflect[trap](...args);
	};

const target = function spx() {
	return "spx";
};
target.a = 1;

export default new Proxy(target, handler);
export const named = "named";
export const record = calls;

/**
 * Empty the record, as the shared log's reset does for the other fixtures.
 * @returns {void}
 */
export function reset() {
	calls.length = 0;
}
