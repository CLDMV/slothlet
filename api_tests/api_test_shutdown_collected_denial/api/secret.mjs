/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shutdown_collected_denial/api/secret.mjs
 *	@Date: 2026-12-02T23:32:32-08:00 (1796283152)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:40:37-08:00 (1798825237)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A leaf a permission rule can deny, so a leaf that calls it exercises the denial path in its flow
 * (#1144).
 * @module api_test_shutdown_collected_denial.secret
 */

/**
 * Answers the secret.
 * @returns {string} The secret.
 */
export function peek() {
	return "secret";
}
