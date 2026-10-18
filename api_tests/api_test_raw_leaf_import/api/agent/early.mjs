/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/api/agent/early.mjs
 *	@Date: 2026-10-17T21:22:49-07:00 (1792297369)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-17T23:16:47-07:00 (1792304207)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf that loads before the leaf it imports (`agent` sorts before `callee`), so the import is
 * served before the api has built its target (#626).
 * @module api_test_raw_leaf_import.agent.early
 */
import { useSecret } from "../callee/ops.mjs";

/**
 * Call the raw import directly.
 * @returns {Promise<string>} The secret.
 */
export async function direct() {
	return await useSecret();
}
