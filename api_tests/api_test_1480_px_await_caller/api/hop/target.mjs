/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1480_px_await_caller/api/hop/target.mjs
 *	@Date: 2026-12-18T02:58:33-08:00 (1797591513)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:15-08:00 (1798824795)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture (#1480): a leaf that reports the caller path it was called as.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Report who called it.
 * @returns {Promise<string>} The caller path, joined with dots.
 */
export async function target() {
	return self.slothlet.metadata.caller().path.join(".");
}
