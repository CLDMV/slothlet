/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_own_proxy_run/api/m/px.mjs
 *	@Date: 2026-12-13T18:38:23-08:00 (1797215903)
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
 * @fileoverview A module's own Proxy over a class instance: the instance's accessor is inherited through the Proxy,
 * whose get trap is logged beside the write-shaped ones.
 * @module api_test_own_proxy_run/api/m/px
 */

import { calls, logged, Side } from "../../lib.mjs";

export default logged("px", new Side(), {
	get(target, key, receiver) {
		calls.push("get");
		return Reflect.get(target, key, receiver);
	}
});
