/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_lazy_add_refusal/mods/mod.mjs
 *	@Date: 2026-12-19T10:19:22-08:00 (1797704362)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T10:47:36-08:00 (1797706056)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The folder a module of the #1705 repro mounts from its own code.
 * @module api_test_1705_lazy_add_refusal/mods/mod
 */

/**
 * A callable leaf the mount brings onto the api.
 * @returns {string} A fixed answer.
 */
export function hello() {
	return "hello";
}
