/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_accessors/user/user.mjs
 *	@Date: 2026-12-20T02:42:35-08:00 (1797763355)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T08:39:23-08:00 (1797784763)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module whose code reads the reloaded module's accessors.
 * @module api_tests/api_test_reload_accessors/user/user
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Run an operation, answering its value or the code of what it threw.
 * @param {function(): *} operation - The operation.
 * @returns {{value: *}|{error: string}} What it answered.
 */
const attempt = (operation) => {
	try {
		return { value: operation() };
	} catch (error) {
		return { error: error?.code ?? String(error?.name ?? error) };
	}
};

/**
 * Read the members the current getters answer, in the same-named file's export and in the sibling's.
 * @returns {object} What each read answered.
 */
export const readCurrent = () => ({
	cur: attempt(() => self.rs.cur.s),
	gcur: attempt(() => self.rs.gx.gcur.s),
	sib: attempt(() => self.rs.sib.hello())
});
