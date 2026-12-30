/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1662_root_inherited_accessor/m/m.mjs
 *	@Date: 2026-12-30T13:13:08-08:00 (1798665188)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T13:36:11-08:00 (1798666571)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a check, answering what it returned, or the code of what it threw.
 * @param {function(): *} check - The check.
 * @returns {*} Its answer, or `{ threw }`.
 */
function answer(check) {
	try {
		return check();
	} catch (error) {
		return { threw: error?.code ?? error?.name ?? "threw" };
	}
}

/**
 * Read `self.x`, the accessor the root inherits.
 * @returns {*} The answer, or `{ threw }`.
 */
export function readX() {
	return answer(() => self.x);
}

/**
 * Read `self.own`, an accessor the root holds itself.
 * @returns {*} The answer, or `{ threw }`.
 */
export function readOwn() {
	return answer(() => self.own);
}
