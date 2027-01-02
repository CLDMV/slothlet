/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_code_caller/api/hop/hop.mjs
 *	@Date: 2026-12-28T05:02:24-08:00 (1798462944)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T05:02:24-08:00 (1798462944)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The leaf the members call, so its `metadata.caller()` names who their code runs as.
 * @module api_test_instance_member_code_caller.api.hop.hop
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * The caller's api path.
 * @returns {string} The path joined, or `host`.
 */
export function who() {
	return self.slothlet.metadata.caller()?.path.join(".") ?? "host";
}
