/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_routines_nested/admin/shutdown.mjs
 *	@Date: 2026-09-08T00:00:00-07:00 (1788850800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:39:34-08:00 (1798825174)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Nested `admin.shutdown` contributor, one level below the mount's own top level
 * (#341) — see `../shutdown.mjs`.
 * @module api_test_routines_nested.admin.shutdown
 * @memberof module:api_test_routines_nested.admin
 */

/**
 * @function shutdown
 * @memberof module:api_test_routines_nested.admin
 * @returns {void}
 */
export default function shutdown() {
	(globalThis.__slothletRoutineLog ??= []).push("nested:admin:shutdown");
}
