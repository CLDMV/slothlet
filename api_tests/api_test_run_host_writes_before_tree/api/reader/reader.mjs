/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_host_writes_before_tree/api/reader/reader.mjs
 *	@Date: 2026-12-01T10:52:53-08:00 (1796151173)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T11:07:34-08:00 (1796152054)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Code that closes `data.cfg.nested` through its own `self` and reads it back (see `lib/closings.mjs`), in another file of the root module than `writer`.
 */
import { self } from "@cldmv/slothlet/runtime";
import { CLOSE, READ } from "../../lib/closings.mjs";

/**
 * Close `data.cfg.nested` through `self`.
 * @param {string} name - The closing.
 * @returns {Promise<void>}
 */
export async function close(name) {
	await self.data.ready();
	CLOSE[name](self);
}

/**
 * Read what a closing made, through `self`.
 * @param {string} name - The closing.
 * @returns {Promise<*>} The read.
 */
export async function read(name) {
	await self.data.ready();
	return READ[name](self);
}
