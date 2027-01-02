/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2118_lazy_handed_node/api/secret/secret.mjs
 *	@Date: 2026-12-30T00:00:00-08:00 (1798617600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:10-08:00 (1798824850)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture (#2118): the node the deny rule covers, with a leaf whose run the handed call
 * should not reach, and a count of the leaf's runs.
 */

/** How many times `peek` has run. */
export let runs = 0;

/** Every call `peek` answered, in order — the run the handed call's reach is asserted on. */
export const calls = [];

/** A leaf the handed node's calls reach. */
export function peek() {
	runs += 1;
	calls.push("peek");
	return "peek";
}
