/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_root_nonenumerable_read/nested/leaf.mjs
 *	@Date: 2026-12-17T21:49:45-08:00 (1797572985)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-17T21:59:26-08:00 (1797573566)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A leaf of the nested module.
 * @module api_test_root_nonenumerable_read.nested.leaf
 */

/**
 * A value.
 * @returns {string} `"LEAF"`.
 * @example
 * api.nested.leaf(); // "LEAF"
 */
export function leaf() {
	return "LEAF";
}
