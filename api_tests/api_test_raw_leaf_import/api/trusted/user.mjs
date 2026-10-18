/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/api/trusted/user.mjs
 *	@Date: 2026-10-17T21:13:05-07:00 (1792296785)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-17T23:16:49-07:00 (1792304209)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf allowed to call the guarded function, through the same helper the probe uses (#626).
 * @module api_test_raw_leaf_import.trusted.user
 */
import * as relay from "../../lib/relay.mjs";

/**
 * Call the guarded function through the helper.
 * @returns {Promise<string>} The secret.
 */
export async function viaRelay() {
	return await relay.call();
}
