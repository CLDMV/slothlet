/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_lazy_add_refusal/mods-pair/refused.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T17:44:52-08:00 (1797817492)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The folder the shared-window rows mount as the refused shape's add: a plain module the add mounts,
 * whose own build is refused by the call the walk's read of the mount path makes through the maker's
 * own Proxy (see maker1 and maker2), so the add is refused with the denial of the call its own walk
 * made. The module itself makes no call: `self` does not resolve at a file's top level, and the denial
 * comes from the maker's trap while the add's walk runs.
 * @module api_test_1705_lazy_add_refusal/mods-pair/refused
 */

/**
 * A callable leaf the mount brings onto the api.
 * @returns {string} A fixed answer.
 */
export function hello() {
	return "hello";
}
