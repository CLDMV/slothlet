/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_serialize_guards/looker/looker.mjs
 *	@Date: 2026-12-24T11:44:12-08:00 (1798141452)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T11:55:47-08:00 (1798142147)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Reads another module's arrays from inside a module call, through its own `self`: what it serializes
 * for a module reader, with the rules applied to it.
 * @module api_test_serialize_guards/looker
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
 * The node at a dotted path below `self`.
 * @param {string} path - The path.
 * @returns {*} The node.
 */
const at = (path) => path.split(".").reduce((node, key) => node[key], self);

/**
 * What the node at a path serializes to, read here.
 * @param {string} path - The path.
 * @returns {string|{threw: string}} The JSON text, or the code of what it threw.
 */
export function json(path) {
	return answer(() => JSON.stringify(at(path)));
}

/**
 * Whether the node at a path answers a `toJSON` of its own.
 * @param {string} path - The path.
 * @returns {string} `typeof` of the `toJSON` member.
 */
export function toJSONType(path) {
	return answer(() => typeof at(path)?.toJSON);
}
