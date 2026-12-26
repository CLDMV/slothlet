/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1464_reload_written/writer.mjs
 *	@Date: 2026-12-25T20:00:02-08:00 (1798257602)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T20:00:02-08:00 (1798257602)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Write a plain object, or a function, below this module's own mount.
 * @param {string} path - The path below the mount.
 * @param {boolean} fn - Whether to write a function.
 * @returns {boolean} True.
 */
export function put(path, fn) {
	const parts = path.split(".");
	const key = parts.pop();
	const holder = parts.reduce((node, part) => node[part], self.w);
	holder[key] = fn ? () => 1 : { z: { y: 1 } };
	return true;
}
