/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_in_host_run_target/slot.mjs
 *	@Date: 2026-12-12T05:10:00-08:00 (1797081000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T05:10:00-08:00 (1797081000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module a test mounts once per module and change, as the member that change is made on.
 * @module api_test_self_in_host_run_target/slot
 */

/**
 * A member to change or delete.
 * @returns {number} 1.
 */
export default function slot() {
	return 1;
}
