/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2093_proxy_member_reads/api/reader.mjs
 *	@Date: 2026-12-22T14:59:59-08:00 (1797980399)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T16:09:29-08:00 (1797984569)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module the rows read through: runs one operation on the module's own Proxy and reports what it
 * answered (#2093).
 * @module api_test_2093_proxy_member_reads/api/reader
 */

import { self } from "@cldmv/slothlet/runtime";
import { OPS } from "../ops.mjs";
import { REC } from "../rec.mjs";

/**
 * Run one operation on the module's own Proxy. The Proxy is acquired with the recorder on, tagged `acquire`, so the
 * load's asks stay out of the row's trap list; the operation itself is tagged `op`.
 * @param {string} name - The operation.
 * @returns {Promise<*>} What the operation answered.
 */
export async function op(name) {
	REC.phase = "acquire";
	REC.on = true;
	const n = self.rpx;
	REC.phase = "op";
	try {
		return await OPS[name](n);
	} finally {
		REC.on = false;
	}
}
