/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_outside_change/api/w.mjs
 *	@Date: 2026-12-23T22:28:30-08:00 (1798093710)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T22:28:30-08:00 (1798093710)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Exports the shared objects and writes to them through `self`.
 */

import { self } from "@cldmv/slothlet/runtime";
export const gs = globalThis.__S1823.objects.gs;
export const so = globalThis.__S1823.objects.so;
export const go = globalThis.__S1823.objects.go;

/**
 * Write an object's accessor from the module that exports it.
 * @param {string} kind - The object.
 * @returns {void}
 */
export function put(kind) {
	self.w[kind].me = 5;
}
