/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_bench/api/px/px.mjs
 *	@Date: 2026-12-20T21:25:13-08:00 (1797830713)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T21:52:14-08:00 (1797832334)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A module's own Proxy over a plain object, with no noting in its traps: the node the cost benchmark reads through
 * (api_tests lane g-1436q, item 8).
 * @module api_test_module_proxy_bench.api.px.px
 */
const target = { o: { deep: { x: "X" } }, a: 1 };

export default new Proxy(target, {});
