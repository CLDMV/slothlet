/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_own_proxy_run/api/m/def.mjs
 *	@Date: 2026-12-13T16:52:38-08:00 (1797209558)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T23:07:29-08:00 (1797232049)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's own Proxy as the file's default export: a Proxy the module made over its own object, whose
 * write-shaped traps are logged.
 * @module api_test_own_proxy_run/api/m/def
 */

import { self } from "@cldmv/slothlet/runtime";
import { logged, obj } from "../../lib.mjs";

export default logged("def", obj());

// The owner's own writers: the module that holds the Proxy writing its own node through `self`, so a row can drive
// the self path with the module's standing (a sibling's writes meet the write-without-read rule with permissions on).
export const ownN = (value) => {
	self.m.def.n = value;
};

export const ownProto = (proto) => {
	Object.setPrototypeOf(self.m.def, proto);
};
