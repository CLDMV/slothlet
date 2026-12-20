/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_getter_answer/api/relay/relay.mjs
 *	@Date: 2026-12-19T19:01:48-08:00 (1797735708)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T19:33:31-08:00 (1797737611)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A module another one hands a function to, which calls it.
 * @module api_test_instance_member_getter_answer.api.relay.relay
 */

/**
 * Call the function handed over.
 * @param {function(): *} fn - The function.
 * @returns {Promise<*>} What it answers.
 */
export async function call(fn) {
	return fn();
}
