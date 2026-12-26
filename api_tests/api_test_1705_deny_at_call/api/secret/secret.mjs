/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_deny_at_call/api/secret/secret.mjs
 *	@Date: 2026-12-21T22:51:52-08:00 (1797922312)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T03:15:52-08:00 (1797938152)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module the rules deny: a callable leaf and a folder.
 */
globalThis.__t1705 ??= { getter: 0, loads: 0, ran: 0 };
globalThis.__t1705.loads++;
export default {
	/**
	 * A getter whose body counts its runs and hands out a function.
	 * @returns {Function} A function answering a fixed value.
	 */
	get lazyFn() {
		globalThis.__t1705.getter++;
		return () => "lazyFn";
	},
	/**
	 * A class the host and modules construct.
	 */
	Thing: class Thing {},
	/**
	 * A callable leaf the other modules and the host call.
	 * @returns {string} A fixed answer; each run is counted.
	 */
	peek() {
		globalThis.__t1705.ran++;
		return "peek";
	},
	/**
	 * A second callable leaf, read at the call sites that name it by other routes.
	 * @returns {string} A fixed answer.
	 */
	poke() {
		return "poke";
	}
};
