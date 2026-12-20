/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_root_placement/nest/seed/sub/a.mjs
 *	@Date: 2026-12-19T22:25:49-08:00 (1797747949)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T22:33:09-08:00 (1797748389)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A function one level down in a root member, for the root-placement suites (#1717): `api.seed.sub.a`,
 * which a reload or an add of the folder at the root merges into a node the host or module code wrote at `seed`.
 * @module api_test_root_placement/nest/seed/sub/a
 */

/**
 * Answer the file's name.
 * @returns {string} `"a"`.
 */
export function a() {
	return "a";
}
