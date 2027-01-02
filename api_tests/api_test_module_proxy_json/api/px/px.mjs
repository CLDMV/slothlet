/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_json/api/px/px.mjs
 *	@Date: 2026-12-19T23:57:17-08:00 (1797753437)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T00:30:30-08:00 (1797755430)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's own Proxy as the self-named default: the held maker of lib/shapes.mjs.
 * @module api_test_module_proxy_json.api.px.px
 */
import { node } from "../../lib/shapes.mjs";

export default node("held", "px");
