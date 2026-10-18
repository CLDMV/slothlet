/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/mount/b.mjs
 *	@Date: 2026-10-17T21:22:49-07:00 (1792297369)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-17T23:16:50-07:00 (1792304210)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf of an `api.slothlet.api.add()` mount whose function a sibling imports raw (#626).
 * @module api_test_raw_leaf_import.mount.b
 */

/**
 * How many times {@link secret} has run.
 * @type {number}
 */
export let hits = 0;

/**
 * The guarded operation.
 * @returns {string} The secret.
 */
export function secret() {
	hits++;
	return "mount-secret";
}
