/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_own_proxy_run/api/m/inst.mjs
 *	@Date: 2026-12-13T16:52:41-08:00 (1797209561)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:38:33-08:00 (1798825113)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A class instance as the file's default export, whose accessor pair lives on the class's prototype and
 * whose backing member is the instance's own.
 * @module api_test_own_proxy_run/api/m/inst
 */

import { Holder } from "../../lib.mjs";

export default new Holder();
