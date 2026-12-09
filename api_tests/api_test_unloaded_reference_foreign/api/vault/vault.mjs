/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unloaded_reference_foreign/api/vault/vault.mjs
 *	@Date: 2026-12-09T07:24:33-08:00 (1796829873)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T07:48:36-08:00 (1796831316)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A folder node with functions and a member.
 * @module api_test_unloaded_reference_foreign.vault
 */

/**
 * A function.
 * @returns {string} "SECRET".
 */
export function get() {
	return "SECRET";
}

/**
 * A function that loads the folder.
 * @returns {string} "OTHER".
 */
export function other() {
	return "OTHER";
}

export const setting = "VAL";
