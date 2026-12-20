/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_table_member/api/callee/holder.mjs
 *	@Date: 2026-12-19T16:44:24-08:00 (1797727464)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T17:02:29-08:00 (1797728549)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #700 — a plain object default whose getter answers the emitter, so a module reads the emitter as a
 * member of the node rather than as a node of its own.
 */
import { bus } from "../../lib/bus.mjs";

export default {
	get bus() {
		return bus;
	}
};
