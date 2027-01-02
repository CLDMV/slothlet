/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_lazy_add_refusal/mods-bad/good.mjs
 *	@Date: 2026-12-19T22:29:05-08:00 (1797748145)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T22:50:56-08:00 (1797749456)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The good module of the folder whose other module throws as it is imported: the add mounting the
 * folder lands this module before the import of its sibling fails, so the failure meets an add that
 * has already placed something.
 * @module api_test_1705_lazy_add_refusal/mods-bad/good
 */

/**
 * A callable leaf the mount brings onto the api.
 * @returns {string} A fixed answer.
 */
export function hello() {
	return "hello";
}
