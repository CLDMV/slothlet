/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_own_proxy_run/api/m/deny.mjs
 *	@Date: 2026-12-13T21:31:52-08:00 (1797226312)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T23:07:32-08:00 (1797232052)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's own Proxy whose write-shaped traps are logged and answer false, so a row can tell a refused
 * trap answer is honoured (#1394).
 * @module api_test_own_proxy_run/api/m/deny
 */

import { calls, logged, obj } from "../../lib.mjs";

const falseTrap = (name) => () => {
	calls.push(name);
	return false;
};

export default logged("deny", obj(), {
	set: falseTrap("set"),
	defineProperty: falseTrap("defineProperty"),
	deleteProperty: falseTrap("deleteProperty"),
	setPrototypeOf: falseTrap("setPrototypeOf")
});
