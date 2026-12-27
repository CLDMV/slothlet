/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2379_lazy_unloaded_node_write/mod/mod.mjs
 *	@Date: 2026-12-26T21:14:37-08:00 (1798348477)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T21:33:21-08:00 (1798349601)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The caller module whose writes the issue's deny rule refuses.
 * @module api_tests/api_test_2379_lazy_unloaded_node_write/mod/mod
 */

import { self } from "@cldmv/slothlet/runtime";

export const del = () => {
	delete self.ns.deep;
};
export const replace = () => {
	self.ns.deep = { mine: 1 };
};
export const writeLabel = () => {
	self.ns.deep.inner.label = "mod";
};
export const deleteLabel = () => {
	delete self.ns.deep.inner.label;
};
