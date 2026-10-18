/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/lib/h2.mjs
 *	@Date: 2026-10-18T02:08:17-07:00 (1792314497)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T02:26:25-07:00 (1792315585)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Helper that imports a leaf, reached by a leaf of another instance (#626).
 * @module api_test_raw_leaf_import.lib.h2
 * @internal
 */
import { useSecret } from "../api/callee/ops.mjs";

/**
 * Call the guarded function.
 * @returns {Promise<string>} The secret.
 */
export async function call() {
	return await useSecret();
}
