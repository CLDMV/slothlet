/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_buffer_context_state/api/files/create.mjs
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
 * @fileoverview Keep an uploaded Buffer in the store on the context state.
 */
import { context } from "@cldmv/slothlet/runtime";
import { storeOf } from "../../lib/store.mjs";

/**
 * Store an upload.
 * @param {{id: string, data: Buffer}} upload - The id and bytes.
 * @returns {string} The id.
 * @example
 * create({ id: "a", data: Buffer.from("x") }); // "a"
 */
export function create(upload) {
	storeOf(context.state).set(upload.id, { data: upload.data });
	return upload.id;
}
