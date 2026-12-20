/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_borrow_cold/user/user.mjs
 *	@Date: 2026-12-20T08:28:32-08:00 (1797784112)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T08:39:25-08:00 (1797784765)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module whose code calls and reads members below a key a run borrows.
 * @module api_tests/api_test_run_borrow_cold/user/user
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Await an operation, answering its value or the code of what it threw.
 * @param {function(): *} operation - The operation.
 * @returns {Promise<*>} What it answered.
 */
const settle = async (operation) => {
	try {
		return await operation();
	} catch (error) {
		return error?.code ?? String(error);
	}
};

/**
 * Call the function while nothing below the key has loaded, then read a member of an element once it has.
 * @returns {Promise<object>} What each answered.
 */
export const callFirst = async () => {
	const called = await settle(() => self.deep.sub.file.get());
	return { called, element: await settle(() => self.deep.sub.file.list[0].a) };
};

/**
 * Read a member of an element first, without waiting for it, then call the function.
 * @returns {Promise<*>} What the call answered.
 */
export const readThenCall = () => {
	void self.deep.sub.file.list[0].a;
	return settle(() => self.deep.sub.file.get());
};

/**
 * Make two calls at once while nothing below the key has loaded.
 * @returns {Promise<Array<*>>} What they answered.
 */
export const callTwice = () => Promise.all([settle(() => self.deep.sub.file.get()), settle(() => self.deep.sub.file.get())]);
