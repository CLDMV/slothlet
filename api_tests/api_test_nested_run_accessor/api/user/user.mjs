/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_nested_run_accessor/api/user/user.mjs
 *	@Date: 2026-12-12T13:56:23-08:00 (1797112583)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T13:56:23-08:00 (1797112583)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module that takes a row's steps through its own `self`.
 * @module api_test_nested_run_accessor.api.user.user
 */

import { self } from "@cldmv/slothlet/runtime";
import { KINDS, snap } from "../../lib/ops.mjs";

/**
 * Take a row's steps.
 * @param {string} kind - A key of KINDS.
 * @returns {Array<*>} What they answered.
 */
export function go(kind) {
	const row = KINDS[kind];
	return row.steps(() => self.ns[row.at]);
}

/**
 * Take a row's steps from a timer.
 * @param {string} kind - A key of KINDS.
 * @returns {Promise<Array<*>>} What they answered.
 */
export function later(kind) {
	return new Promise((resolve, reject) => {
		setTimeout(() => {
			try {
				resolve(go(kind));
			} catch (error) {
				reject(error);
			}
		}, 1);
	});
}

/**
 * What the objects hold, as `self` reads them.
 * @returns {object} What each holds.
 */
export function held() {
	return snap(self.ns);
}
