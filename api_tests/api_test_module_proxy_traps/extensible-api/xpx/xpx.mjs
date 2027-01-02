/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_traps/extensible-api/xpx/xpx.mjs
 *	@Date: 2026-12-20T21:12:28-08:00 (1797829948)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T21:52:14-08:00 (1797832334)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A module's own Proxy as the self-named default, whose every trap notes itself in the shared record before it answers
 * as the target does, with a `close` export beside it that the module runs to close its own target. Whether the node
 * takes new members is asked of the Proxy once per ask, and a closed target is brought in step with the node
 * (docs/PERMISSIONS.md).
 * @module api_test_module_proxy_traps.api.xpx.xpx
 */
import { note } from "../../lib/log.mjs";

const target = { v: 1, a: 2 };

/**
 * The traps that take a key, which the record notes beside the trap.
 * @type {Set<string>}
 */
const KEYED = new Set(["get", "set", "has", "deleteProperty", "getOwnPropertyDescriptor", "defineProperty"]);

const handler = {};
for (const trap of [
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
]) {
	handler[trap] = (...args) => {
		note(trap, KEYED.has(trap) ? args[1] : undefined);
		return Reflect[trap](...args);
	};
}

export default new Proxy(target, handler);

export const meta = { m: 1 };

/**
 * The module closing its own target: no trap of the Proxy runs, and every later extensibility ask of the node
 * answers what the Proxy says, which is `false` from here on.
 * @returns {string} "closed".
 */
export function close() {
	Object.preventExtensions(target);
	return "closed";
}
