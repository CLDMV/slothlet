/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_getter_plain/api/writer/writer.mjs
 *	@Date: 2026-12-02T18:54:26-08:00 (1796266466)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T18:59:21-08:00 (1796266761)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that writes to the plain object the `holder` getter answers, through its own `self`.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Write `n` to the plain object the `obj` getter answers, as module code does, and read it back.
 * @param {number} n - The value to write.
 * @returns {number} What the write reads back.
 */
export function writeObj(n) {
	self.holder.obj.n = n;
	return self.holder.obj.n;
}
