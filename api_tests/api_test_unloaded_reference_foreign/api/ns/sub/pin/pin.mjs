/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unloaded_reference_foreign/api/ns/sub/pin/pin.mjs
 *	@Date: 2026-12-09T07:24:33-08:00 (1796829873)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T08:24:52-08:00 (1796833492)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
/**
 * A function node that pins its caller onto a callback and hands the callback back.
 * @module api_test_unloaded_reference_foreign.ns.sub.pin
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Hand back a callback that calls `ns.sub.act`, pinned to this leaf's caller.
 * @returns {Function} The pinned callback.
 */
export default function pin() {
	return self.slothlet.pin.caller(() => self.ns.sub.act());
}
