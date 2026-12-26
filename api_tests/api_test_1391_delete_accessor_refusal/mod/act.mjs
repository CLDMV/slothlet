/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1391_delete_accessor_refusal/mod/act.mjs
 *	@Date: 2026-12-18T06:22:38-08:00 (1797603758)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T23:23:50-08:00 (1797751430)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Deletes a member of an object below `self` as this module, and answers the error code.
 * @module api_tests/api_test_1391_delete_accessor_refusal/mod/act
 */

import { self } from "@cldmv/slothlet/runtime";

const at = (path) => path.reduce((holder, key) => holder[key], self);

/**
 * Delete a member of an object reached through `self` by a route.
 * @param {string[]} path - Path of the holder below `self`.
 * @param {string} member - The member to delete.
 * @param {string} route - `delete` (the delete operator) or `reflect` (Reflect.deleteProperty).
 * @returns {string} The error code thrown, "ok", or "refused" when the delete answered false without throwing.
 */
export function act(path, member, route) {
	let code = "ok";
	try {
		const holder = at(path);
		if (route === "delete") {
			if (!delete holder[member]) code = "refused";
		} else if (route === "reflect") {
			if (!Reflect.deleteProperty(holder, member)) code = "refused";
		} else {
			code = `unknown route ${route}`;
		}
	} catch (error) {
		code = error?.code ?? error?.message;
	}
	return code;
}
