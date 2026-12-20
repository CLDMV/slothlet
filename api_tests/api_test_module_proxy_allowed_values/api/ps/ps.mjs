/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_allowed_values/api/ps/ps.mjs
 *	@Date: 2026-12-19T20:19:13-08:00 (1797740353)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T20:28:46-08:00 (1797740926)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's own Proxy as the self-named default: the switching Proxy of lib/shapes.mjs.
 * @module api_test_module_proxy_allowed_values.api.ps.ps
 */
import { switching } from "../../lib/shapes.mjs";

export default switching();
