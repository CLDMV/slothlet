/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api/user/u.mjs
 *	@Date: 2026-10-18T00:40:34-07:00 (1792309234)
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
 * @fileoverview Leaf importing another leaf through a package `#imports` entry (#626).
 * @module api_test_raw_leaf_import.subpath.user.u
 */
import { guarded } from "#target";

/**
 * Call the guarded function imported through `#imports`.
 * @returns {Promise<string>} The secret.
 */
export async function direct() {
	return await guarded();
}
