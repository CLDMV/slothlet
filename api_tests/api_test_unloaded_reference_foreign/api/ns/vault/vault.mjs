/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unloaded_reference_foreign/api/ns/vault/vault.mjs
 *	@Date: 2026-12-09T07:24:33-08:00 (1796829873)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T07:48:35-08:00 (1796831315)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A nested folder node with functions.
 * @module api_test_unloaded_reference_foreign.ns.vault
 */

/**
 * A function.
 * @returns {string} "NSSECRET".
 */
export function get() {
	return "NSSECRET";
}

/**
 * A function that is not the target of a rule's restriction.
 * @returns {string} "NSOTHER".
 */
export function other() {
	return "NSOTHER";
}
