/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2379_pattern_reach/mod/mod.mjs
 *	@Date: 2026-12-27T12:47:00-08:00 (1798404420)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T13:05:26-08:00 (1798405526)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

export const delDeep = () => {
	delete self.ns.deep;
};
export const delLeaf = () => {
	delete self.ns.leaf;
};
export const delNs = () => {
	delete self.ns;
};
export const delLeafSub = () => {
	delete self.ns.leaf.sub;
};
export const delDeepInnerA = () => {
	delete self.ns.deep.inner.a;
};
