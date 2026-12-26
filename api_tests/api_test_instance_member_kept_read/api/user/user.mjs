/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_kept_read/api/user/user.mjs
 *	@Date: 2026-12-21T03:10:48-08:00 (1797851448)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T14:42:59-08:00 (1797979379)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module that keeps a node it awaited and reads it again, so the rules' caller (`user.**`) matches it.
 * @module api_test_instance_member_kept_read.api.user.user
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Await the node once, keep it, and read one member of it `times` times.
 * @param {string} name - The node's name under the api root.
 * @param {string} member - The member read.
 * @param {number} times - How many reads are made through the kept node.
 * @returns {Promise<Array<*>>} Each read's answer, or the error's name when it was refused.
 */
export async function keptReads(name, member, times) {
	const node = await self[name];
	const answers = [];
	for (let i = 0; i < times; i++) {
		try {
			answers.push(node[member]);
		} catch (error) {
			answers.push(error.constructor.name);
		}
	}
	return answers;
}
