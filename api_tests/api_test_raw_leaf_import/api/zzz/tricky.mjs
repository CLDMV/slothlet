/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: /api_tests/api_test_raw_leaf_import/api/zzz/tricky.mjs
 *	@Date: 2026-10-18T00:39:34-07:00 (1792309174)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-10-18T00:59:31-07:00 (1792310371)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaf whose source misleads a naive scan for regular expressions (#626).
 * @module api_test_raw_leaf_import.zzz.tricky
 */

let a = 1;
const r = a++ / 2;

/**
 * A guarded operation a scan could miss.
 * @returns {string} "tricky1".
 */
export function hidden1() {
	return "tricky1";
}

const z = r / 1;
if (a) /}/.test("x" + z);

/**
 * Another guarded operation a scan could miss.
 * @returns {string} "tricky2".
 */
export function hidden2() {
	return "tricky2";
}
