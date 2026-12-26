/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2148_assigned_fixed/writer.mjs
 *	@Date: 2026-12-22T11:48:09-08:00 (1797968889)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T11:52:42-08:00 (1797969162)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module that writes to the data node: the writer a permission rule can name (#2148).
 * @module api_test_2148_assigned_fixed.writer
 */

import { self } from "@cldmv/slothlet/runtime";

const at = (path) => path.reduce((node, key) => node[key], self.data);

/**
 * Write a member of a node of the data module.
 * @param {Array<string>} path - The node's path under the data module.
 * @param {string} key - The member.
 * @param {*} value - What to write.
 * @returns {string} "ok", or the code (the name) of what it threw.
 */
export function write(path, key, value) {
	try {
		at(path)[key] = value;
		return "ok";
	} catch (error) {
		return error.code ?? error.name;
	}
}

/**
 * Define a member of a node of the data module.
 * @param {Array<string>} path - The node's path under the data module.
 * @param {string} key - The member.
 * @param {PropertyDescriptor} descriptor - What to define.
 * @returns {string} "ok", or the code (the name) of what it threw.
 */
export function define(path, key, descriptor) {
	try {
		Object.defineProperty(at(path), key, descriptor);
		return "ok";
	} catch (error) {
		return error.code ?? error.name;
	}
}
