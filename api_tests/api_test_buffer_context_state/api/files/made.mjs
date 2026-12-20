/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_buffer_context_state/api/files/made.mjs
 *	@Date: 2026-11-30T02:10:29-08:00 (1796033429)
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
 * @fileoverview Hand back Buffers the module itself made from stored bytes.
 */
import { context } from "@cldmv/slothlet/runtime";
import { storeOf } from "../../lib/store.mjs";

/**
 * A copy of the stored bytes, made here (as a store that keeps its own copy does).
 * @param {string} id - The id.
 * @returns {Promise<{data: Buffer, slice: Buffer, view: Uint8Array}>} A copy, a slice and a typed-array view.
 * @example
 * (await made("a")).data.toString(); // "x"
 */
export async function made(id) {
	const file = storeOf(context.state).get(id);
	const data = Buffer.from(file.data);
	return { data, slice: data.subarray(0, 4), view: new Uint8Array(data) };
}
