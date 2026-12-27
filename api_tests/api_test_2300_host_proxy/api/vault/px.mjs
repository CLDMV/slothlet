/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2300_host_proxy/api/vault/px.mjs
 *	@Date: 2026-12-27T05:40:46+00:00 (1798350046)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T22:20:14-08:00 (1798352414)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module's own Proxy the host closes over: the deny on the folder must keep gating it whatever closure the host
 * applies (#2398).
 * @module api_test_2300_host_proxy.api.vault.px
 */
const own = {
	deep: { pub: "SECRET" },
	fn() {
		return "CALLED";
	}
};

export default new Proxy(own, {});
