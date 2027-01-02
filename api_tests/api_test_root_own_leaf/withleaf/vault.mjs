/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_root_own_leaf/withleaf/vault.mjs
 *	@Date: 2026-11-15T13:59:40-08:00 (1794779980)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:39:30-08:00 (1798825170)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The member the root function reads.
 * @module api_test_root_own_leaf.vault
 */

/**
 * The secret.
 * @returns {string} `"SECRET"`.
 * @example
 * api.vault.get(); // "SECRET"
 */
export function get() {
	return "SECRET";
}
