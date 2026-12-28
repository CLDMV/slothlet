/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2379_scan_names/mod/mod.mjs
 *	@Date: 2026-12-27T23:35:32-08:00 (1798443332)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T23:43:52-08:00 (1798443832)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

export const delNs = () => {
	delete self.ns;
};
export const delE = () => {
	delete self.e;
};
export const delTask = () => {
	delete self.task;
};
export const delDeep = () => {
	delete self.ns.deep;
};
export const delLeaf = () => {
	delete self.ns.leaf;
};
export const delSolo = () => {
	delete self.ns.solo;
};
export const delSoloCfg = () => {
	delete self.ns.solo.cfg;
};
export const putDeepEmpty = () => {
	self.ns.deep = {};
};
export const putSoloCfg = () => {
	self.ns.solo.cfg = {};
};
export const putSoloLabel = () => {
	self.ns.solo.label = "mod";
};
export const putSoloFresh = () => {
	self.ns.solo.fresh = "mod";
};
export const putMathN = () => {
	self.math.n = 5;
};
export const putMathLabel = () => {
	self.math.label = "W";
};
export const putTaskAutoIP = () => {
	self.task.autoIP = "mod";
};
