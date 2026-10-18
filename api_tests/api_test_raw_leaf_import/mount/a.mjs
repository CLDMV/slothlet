/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/mount/a.mjs
 *	@Date: 2026-10-17T21:22:49-07:00 (1792297369)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T00:59:32-07:00 (1792310372)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf of an `api.slothlet.api.add()` mount importing a sibling leaf of the mount raw (#626).
 * @module api_test_raw_leaf_import.mount.a
 */
import { secret, hitCount } from "./b.mjs";

/**
 * Call the sibling's guarded function directly.
 * @returns {Promise<string>} The secret.
 */
export async function direct() {
	return await secret();
}

/**
 * Read the sibling's counter where the api runs it.
 * @returns {Promise<number>} The counter.
 */
export async function readHits() {
	return await hitCount();
}
