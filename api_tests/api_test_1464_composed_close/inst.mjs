/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1464_composed_close/inst.mjs
 *	@Date: 2026-12-20T16:50:01-08:00 (1797814201)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T17:17:02-08:00 (1797815822)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A lone class-instance default: one file, one export.
 * @module api_test_1464_composed_close.inst
 */

/** The instance default. */
export default new (class Inst {
	/** @returns {string} Its answer. */
	who() {
		return "inst";
	}
})();
