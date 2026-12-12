/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_build_window/reader/reader.mjs
 *	@Date: 2026-12-11T21:10:00-08:00 (1797052200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T21:10:00-08:00 (1797052200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that reads what the host wrote, and writes to the api root it was handed.
 * @module api_test_build_window/reader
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
 * Read `hidden` beneath a path of the api, as this module.
 * @param {Array<string>} path - The path, from the root.
 * @returns {*} The member, or `{ threw }`.
 */
export function read(path) {
	return answer(() => {
		let node = self;
		for (const key of path) node = node[key];
		return node.hidden;
	});
}

/**
 * Write to, define on and delete from the api root this module was handed.
 * @param {object} api - The api root.
 * @param {string} key - The member.
 * @returns {Record<string, *>} Each route's answer.
 */
export function rootChange(api, key) {
	return {
		set: answer(() => {
			api[key] = 1;
			return "wrote";
		}),
		define: answer(() => Object.defineProperty(api, key + "d", { value: 1, configurable: true, enumerable: true, writable: true }) === api),
		remove: answer(() => delete api[key])
	};
}
