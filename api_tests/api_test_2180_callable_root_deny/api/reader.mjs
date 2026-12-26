/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2180_callable_root_deny/api/reader.mjs
 *	@Date: 2026-12-25T23:11:50-08:00 (1798269110)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T00:02:43-08:00 (1798272163)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a check, answering what it returned, or the code (or name) of what it threw.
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

export const secret = () => answer(() => self.things.x.conn.self.secret);
export const other = () => answer(() => self.things.x.conn.other.secret);
export const plain = () => answer(() => self.things.x.conn.secret);
export const open = () => answer(() => self.things.x.conn.self.open());
