/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/framework-hashes.browser.mjs
 *	@Date: 2026-12-21T11:17:28-08:00 (1797880648)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T11:56:48-08:00 (1797883008)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `#helpers/framework-hashes` under the `browser` condition, and wherever the `node` condition does not
 * apply: an empty list, as a page has no script hashes to compare with (#1756).
 * @module @cldmv/slothlet/helpers/framework-hashes.browser
 * @internal
 */

import { Map } from "#helpers/intrinsics";

/** @type {Map<string, Array<string>>} */
export default new Map();
