/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shutdown_collected_import/api/secret.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T15:49:51-08:00 (1796255391)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A leaf a permission rule can deny, so a leaf that calls it after an `import()` exercises the denial
 * path in the same flow (#1139).
 * @module api_test_shutdown_collected_import.secret
 */

/**
 * Answers the secret.
 * @returns {string} The secret.
 */
export function peek() {
	return "secret";
}
