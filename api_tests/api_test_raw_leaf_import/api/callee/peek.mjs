/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/api/callee/peek.mjs
 *	@Date: 2026-10-17T21:13:05-07:00 (1792296785)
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
 * @fileoverview Sibling leaf of `callee/ops.mjs` in the same folder, importing it raw (#626).
 * @module api_test_raw_leaf_import.callee.peek
 */
import { useSecret, run } from "./ops.mjs";

/**
 * Call the sibling's guarded function directly.
 * @returns {Promise<string>} The secret.
 */
export async function direct() {
	return await useSecret();
}

/**
 * Call a sibling function this leaf is allowed to call.
 * @returns {Promise<string>} "ran".
 */
export async function allowed() {
	return await run(() => "ran");
}
