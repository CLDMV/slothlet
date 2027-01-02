/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1954_handoff/api/lazy.mjs
 *	@Date: 2027-01-02T04:31:37-08:00 (1798893097)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T04:31:41-08:00 (1798893101)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Call the host's own lazy maker, so the bind it writes is written while this module's call runs.
 * @returns {number} What the call gave.
 */
export const make = () => {
	globalThis.__I2762_HOSTLAZY?.();
	return 1;
};
