/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2300_host_proxy/api/ep.mjs
 *	@Date: 2026-12-27T05:40:46+00:00 (1798350046)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T22:20:13-08:00 (1798352413)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module's own Proxy at a root-level file, for the rules beneath its members (#1880).
 * @module api_test_2300_host_proxy.api.ep
 */
export default new Proxy({ box: { s: "SECRET" }, a: 1 }, {});
