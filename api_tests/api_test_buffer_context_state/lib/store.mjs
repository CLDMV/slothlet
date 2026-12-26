/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_buffer_context_state/lib/store.mjs
 *	@Date: 2026-11-30T00:54:20-08:00 (1796028860)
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
 * @fileoverview An in-memory file store kept on the instance's context state.
 */

/**
 * The store on `state`, made on first use.
 * @param {object} state - The context's state object.
 * @returns {Map<string, {data: Buffer}>} The store.
 * @example
 * storeOf(context.state).set("a", { data });
 */
export function storeOf(state) {
	if (!state.files) state.files = new Map();
	return state.files;
}
