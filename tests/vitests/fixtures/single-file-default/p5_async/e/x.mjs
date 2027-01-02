/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/fixtures/single-file-default/p5_async/e/x.mjs
 *	@Date: 2026-11-14T08:20:39-08:00 (1794673239)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:02-08:00 (1798825382)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An async default-export function and an async named export (#773).
 * @module single-file-default.p5_async
 */

/**
 * The file's default export.
 * @returns {Promise<string>} Where it comes from.
 */
export default async function run() {
	return "e/x.mjs:default";
}

/**
 * A named export.
 * @returns {Promise<string>} Where it comes from.
 */
export async function helper() {
	return "e/x.mjs:helper";
}
