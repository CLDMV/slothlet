/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_own_member_shadow/mod/act.mjs
 *	@Date: 2026-12-19T14:35:46-08:00 (1797719746)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T15:53:48-08:00 (1797724428)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Prepares an instance-own member through the module's own closure over the instance, then writes and
 * reads a member of an object as this module, in the flow it is called in.
 * @module api_tests/api_test_run_own_member_shadow/mod/act
 */

import { self } from "@cldmv/slothlet/runtime";

const ROUTES = {
	prime: (holder) => holder.prime(),
	assign: (holder, member) => {
		holder[member] = 7;
	},
	read: (holder, member) => holder[member],
	plain: (holder) => holder.plain()
};

const at = (path) => path.reduce((holder, key) => holder[key], self);

/**
 * Run one step on an object reached through `self`, and read back what it holds.
 * @param {string[]} path - Path of the holder below `self`.
 * @param {string} member - The member written, prepared or read.
 * @param {string} route - The step to run.
 * @param {string} [readBack] - The member read afterwards, when it is not the one the step is about.
 * @returns {string} JSON of the error code (or "ok") and the value read afterwards ("unreadable" when reading it is
 *   refused).
 */
export function act(path, member, route, readBack) {
	let code = "ok";
	let after;
	try {
		const answered = ROUTES[route](at(path), member);
		if (readBack === undefined && answered !== undefined) after = answered;
	} catch (error) {
		code = error?.code ?? error?.message;
	}
	if (after === undefined) {
		try {
			after = at(path)[readBack ?? member];
		} catch {
			after = "unreadable";
		}
	}
	return JSON.stringify({ code, after });
}

/**
 * Run a sequence of steps in one run this module opens itself — nested, when the caller already runs in one.
 * @param {function(function(...*): Promise<string>): Promise<*>} fn - The steps, handed one writer.
 * @returns {Promise<*>} What the steps answered.
 */
export async function inRunFlow(fn) {
	return self.slothlet.context.run.self({}, () => fn((...args) => act(...args)));
}
