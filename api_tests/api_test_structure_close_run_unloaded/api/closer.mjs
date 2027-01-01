/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_structure_close_run_unloaded/api/closer.mjs
 *	@Date: 2026-12-13T21:49:12-08:00 (1797227352)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:40:59-08:00 (1798825259)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

const at = (path) => (path === "" ? self : path.split(".").reduce((node, key) => node[key], self));

/**
 * Close a node of the api through the module's view of it: the answer, or the code of what it threw.
 * @param {string} path - The api path, `""` for the root.
 * @param {"freeze"|"seal"|"preventExtensions"} way - The closing.
 * @returns {string} The answer.
 */
export function close(path, way) {
	try {
		Object[way](at(path));
		return "ok";
	} catch (error) {
		return error.code ?? `${error.constructor.name}: ${error.message}`;
	}
}
