/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_proxy_member_merge/dn/probe.mjs
 *	@Date: 2026-12-18T10:00:00-08:00 (1797616800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T10:00:00-08:00 (1797616800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that reads a Proxy member, has its target drop the key, and lists what is left.
 * @module api_test_proxy_member_merge.dn.probe
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Read `o` through the Proxy member, drop it from the Proxy's target, and list the member's keys.
 * @returns {Promise<string[]>} The keys.
 */
export const run = async () => {
	const l2 = (await self.pd).deep.l2;
	void l2.o;
	self.pd.ctl.drop("o");
	return Object.keys(l2);
};
