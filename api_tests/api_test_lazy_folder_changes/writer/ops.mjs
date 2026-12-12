/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lazy_folder_changes/writer/ops.mjs
 *	@Date: 2026-12-12T05:51:01-08:00 (1797083461)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T07:37:15-08:00 (1797089835)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Another module writing `ns` through `self`. Mounted twice, as `writer` and as `intruder`, so a test can
 * grant the write to one and not the other.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Assign a member of `ns`.
 * @param {string} key - The member's name.
 * @param {*} value - Its value.
 * @returns {string} `"done"`, or the code the write was refused with.
 * @example
 * assign("alpha", 1); // "done"
 */
export function assign(key, value) {
	try {
		self.ns[key] = value;
		return "done";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Define a member of `ns`.
 * @param {string} key - The member's name.
 * @param {*} value - Its value.
 * @returns {string} `"done"`, or the code the definition was refused with.
 * @example
 * define("alpha", 1); // "done"
 */
export function define(key, value) {
	try {
		Object.defineProperty(self.ns, key, { value, writable: true, enumerable: true, configurable: true });
		return "done";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}
