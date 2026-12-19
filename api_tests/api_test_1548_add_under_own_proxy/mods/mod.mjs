/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1548_add_under_own_proxy/mods/mod.mjs
 *	@Date: 2026-12-18T08:00:46-08:00 (1797609646)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T08:22:40-08:00 (1797610960)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The folder a module of the #1548 repro mounts from its own code.
 * @module api_test_1548_add_under_own_proxy/mods/mod
 */

/**
 * A callable leaf the mount brings onto the api.
 * @returns {string} A fixed answer.
 */
export function hello() {
	return "hello";
}
