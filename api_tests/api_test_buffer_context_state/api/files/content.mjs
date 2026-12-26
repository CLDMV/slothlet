/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_buffer_context_state/api/files/content.mjs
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
 * @fileoverview Hand back a stored upload's bytes.
 */
import { context } from "@cldmv/slothlet/runtime";
import { storeOf } from "../../lib/store.mjs";

/**
 * The bytes stored under an id.
 * @param {string} id - The id.
 * @returns {Promise<{data: Buffer}>} The bytes.
 * @example
 * (await content("a")).data.toString(); // "x"
 */
export async function content(id) {
	const file = storeOf(context.state).get(id);
	return { data: file.data };
}
