/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_import_state/api/vault.mjs
 *	@Date: 2026-11-12T23:18:06-08:00 (1794554286)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:36:26-08:00 (1798824986)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What the other modules of this fixture are allowed, or not, to read.
 * @module api_test_import_state.vault
 */

/**
 * What the vault holds.
 * @returns {string} The secret.
 * @example
 * api.vault.get(); // "SECRET"
 */
export function get() {
	return "SECRET";
}
