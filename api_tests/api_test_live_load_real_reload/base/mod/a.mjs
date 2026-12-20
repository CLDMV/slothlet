/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_load_real_reload/base/mod/a.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T23:59:32-08:00 (1797667172)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { EventEmitter } from "node:events";
import "../../lib/gate.mjs";

// The file's top level runs synchronously once the helper settles, in each copy that imported it: the listener it
// registers is pinned to the load the registration is told to.
new EventEmitter().on("tick", () => {});

export function ping() {
	return "pong";
}
