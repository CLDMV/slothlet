/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_traps/api/rpx/rpx.mjs
 *	@Date: 2026-12-19T17:36:30-08:00 (1797730590)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T18:04:08-08:00 (1797732248)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A module's own Proxy as the self-named default, whose every trap notes itself in the shared record before it answers
 * as the target does.
 * @module api_test_module_proxy_traps.api.rpx.rpx
 */
import { note } from "../../lib/log.mjs";

const target = { box: { s: "SECRET" }, a: 1 };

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
