/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/fixtures/single-file-default/p7_nested/a/e/x.mjs
 *	@Date: 2026-11-14T08:20:39-08:00 (1794673239)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:03-08:00 (1798825383)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The single-file folder one level down: `a/e/x.mjs` (#773).
 * @module single-file-default.p7_nested
 */

/**
 * The file's default export.
 * @returns {string} Where it comes from.
 */
export default function run() {
	return "a/e/x.mjs:default";
}

/**
 * A named export.
 * @returns {string} Where it comes from.
 */
export function helper() {
	return "a/e/x.mjs:helper";
}
