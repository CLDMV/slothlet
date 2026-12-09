/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unloaded_reference_foreign/api/ns/sub/act/act.mjs
 *	@Date: 2026-12-09T07:24:33-08:00 (1796829873)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T07:48:35-08:00 (1796831315)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A function node that reports who called it.
 * @module api_test_unloaded_reference_foreign.ns.sub.act
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Report the caller.
 * @returns {string} "ACT by" and the caller's api path, or null.
 */
export default function act() {
	return `ACT by ${self.slothlet.metadata.caller()?.path?.join(".") ?? null}`;
}
