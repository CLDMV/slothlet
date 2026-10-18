/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/mount/a.mjs
 *	@Date: 2026-10-17T21:22:49-07:00 (1792297369)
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
 * @fileoverview Leaf of an `api.slothlet.api.add()` mount importing a sibling leaf of the mount raw (#626).
 * @module api_test_raw_leaf_import.mount.a
 */
import { secret, hits } from "./b.mjs";

/**
 * Call the sibling's guarded function directly.
 * @returns {Promise<string>} The secret.
 */
export async function direct() {
	return await secret();
}

/**
 * Read the sibling's live counter.
 * @returns {number} The counter.
 */
export function readHits() {
	return hits;
}
