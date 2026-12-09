/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unloaded_reference_calls/api/vault/vault.mjs
 *	@Date: 2026-12-09T07:21:34-08:00 (1796829694)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T07:48:33-08:00 (1796831313)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The target.
 * @module api_test_unloaded_reference_calls.vault
 */

/**
 * The function a reference points at.
 * @returns {string} "SECRET".
 */
export function get() {
	return "SECRET";
}

export const setting = "VAL";
