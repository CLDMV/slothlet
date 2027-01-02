/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_code_caller/api/user/user.mjs
 *	@Date: 2026-12-28T05:02:24-08:00 (1798462944)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T05:02:24-08:00 (1798462944)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module the rows call and write through.
 * @module api_test_instance_member_code_caller.api.user.user
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Define a function on a node from outside the node's own file.
 * @param {Array<string>} segments - The node's path.
 * @param {string} name - The member's name.
 * @returns {Promise<void>} Resolves once it is defined.
 */
export async function define(segments, name) {
	let node = self;
	for (const segment of segments) node = await node[segment];
	Object.defineProperty(node, name, { value: () => self.hop.who(), writable: true, configurable: true, enumerable: true });
}

/**
 * Run a call with this module's `self`, as this module's own code makes it.
 * @param {(root: object) => *} call - The call.
 * @returns {Promise<*>} What the call answers.
 */
export async function go(call) {
	return await call(self);
}
