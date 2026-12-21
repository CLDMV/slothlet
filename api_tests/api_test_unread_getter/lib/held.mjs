/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unread_getter/lib/held.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T15:54:34-08:00 (1797810874)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The holder of the functions the fixture's getters answer, and of the promise one of them returns.
 * @module api_tests/api_test_unread_getter/lib/held
 */

import { state } from "./state.mjs";

/** The functions the getters answer, and the promise maker. Nothing here is a member of a module's api. */
export const held = {
	fn() {
		state.runs.fncalls = (state.runs.fncalls ?? 0) + 1;
		return "ran";
	},
	fn2() {
		state.runs.fn2calls = (state.runs.fn2calls ?? 0) + 1;
		return "ran2";
	},
	/**
	 * Make a promise the rows can reject, and record it for them.
	 * @returns {Promise<void>} The promise.
	 */
	make() {
		let refuse = null;
		const promise = new Promise((resolve, reject) => {
			refuse = reject;
		});
		state.fail = refuse;
		state.promise = promise;
		return promise;
	}
};
