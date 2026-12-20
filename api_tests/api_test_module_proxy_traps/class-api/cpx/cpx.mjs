/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_traps/class-api/cpx/cpx.mjs
 *	@Date: 2026-12-19T19:09:09-08:00 (1797736149)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T19:33:31-08:00 (1797737611)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A module's own Proxy over a class instance as the self-named default, whose every trap notes itself in the shared
 * record before it answers as the target does.
 * @module api_test_module_proxy_traps.class-api.cpx.cpx
 */
import { note } from "../../lib/log.mjs";

/**
 * The class whose instance the Proxy stands over.
 */
class C {
	box = { s: "SECRET" };
	a = 1;
	/**
	 * A method of the class.
	 * @returns {string} "m".
	 */
	m() {
		return "m";
	}
}

const target = new C();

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
