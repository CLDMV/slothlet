/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1739_fn_root_proto/mod/view.mjs
 *	@Date: 2026-12-31T02:41:46-08:00 (1798713706)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-31T02:51:26-08:00 (1798714286)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A module whose getter reads the root's `prototype` through `self`, so the describe runs as module code in the
 * reader's flow (#1739).
 */
import { self } from "@cldmv/slothlet/runtime";

export const view = () => ({
	get desc() {
		return Object.getOwnPropertyDescriptor(self, "prototype");
	}
});
