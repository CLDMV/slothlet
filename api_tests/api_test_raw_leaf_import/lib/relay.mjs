/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/lib/relay.mjs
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
 * @fileoverview Helper that imports a leaf's file raw and re-exports its function (#626).
 * @module api_test_raw_leaf_import.lib.relay
 * @internal
 */
import { useSecret } from "../api/callee/ops.mjs";

/**
 * The guarded function as the helper received it.
 * @type {Function}
 */
export const fn = useSecret;

/**
 * Call the guarded function from the helper.
 * @returns {Promise<string>} The secret.
 */
export async function call() {
	return await useSecret();
}
