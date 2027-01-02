/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_parity_asyncroot/api/root.mjs
 *	@Date: 2026-11-15T17:03:38-08:00 (1794791018)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:40:13-08:00 (1798825213)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The api root, an async arrow: doubles its argument.
 * @param {number} n - The number.
 * @returns {Promise<number>} Twice `n`.
 */
const root = async (n) => n * 2;
export default root;
