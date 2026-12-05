/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_scope_function_writes/victim/v.mjs
 *	@Date: 2026-11-30T20:42:53-08:00 (1796100173)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T20:46:18-08:00 (1796100378)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A class and a plain function a scope writes to.
 * @module api_test_scope_function_writes.victim.v
 */

/** A class whose own properties and prototype a scope changes. */
export class Account {
	/**
	 * @returns {number} The balance.
	 */
	balance() {
		return 100;
	}
}

/**
 * A plain function, whose `prototype` is an object of its own.
 * @returns {number} One.
 */
export function echo() {
	return 1;
}

/** An object node a scope closes. */
export const cfg = { a: 1 };
