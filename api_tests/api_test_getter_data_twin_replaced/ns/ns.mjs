/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_data_twin_replaced/ns/ns.mjs
 *	@Date: 2026-12-19T15:27:17-08:00 (1797722837)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T16:59:43-08:00 (1797728383)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What replaces `api_test_getter_data_twin`'s `ns`: the member `n`, a getter there, is a function here,
 * holding a data member `s` of its own.
 * @module api_tests/api_test_getter_data_twin_replaced/ns/ns
 */

/**
 * The function at `n`.
 * @returns {number} 1.
 */
function n() {
	return 1;
}
n.s = "value";

/** The default export: `n` as a function. */
export default { n };
