/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_own_proxy_run/api/m/thr.mjs
 *	@Date: 2026-12-13T21:31:52-08:00 (1797226312)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T23:07:34-08:00 (1797232054)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's own Proxy whose `set` trap is logged and throws, so a row can tell a trap's throw is
 * honoured (#1394).
 * @module api_test_own_proxy_run/api/m/thr
 */

import { calls, logged, obj } from "../../lib.mjs";

export default logged("thr", obj(), {
	set() {
		calls.push("set");
		throw new Error("THR_SET");
	}
});
