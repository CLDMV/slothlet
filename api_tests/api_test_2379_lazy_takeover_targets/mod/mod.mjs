/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2379_lazy_takeover_targets/mod/mod.mjs
 *	@Date: 2026-12-27T10:11:36-08:00 (1798395096)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T20:18:21-08:00 (1798431501)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The caller module whose changes the cases hold to the rules.
 * @module api_tests/api_test_2379_lazy_takeover_targets/mod/mod
 */

import { self } from "@cldmv/slothlet/runtime";

export const delDeep = () => {
	delete self.ns.deep;
};
export const replaceDeep = () => {
	self.ns.deep = { mine: 1 };
};
export const delLeaf = () => {
	delete self.ns.leaf;
};
export const replaceLeaf = () => {
	self.ns.leaf = { mine: 1 };
};
export const delInner = () => {
	delete self.ns.deep.inner;
};
export const replaceInner = () => {
	self.ns.deep.inner = { mine: 1 };
};
export const delNs = () => {
	delete self.ns;
};
export const callRun = () => self.ns.deep.run();
export const delExtBox = () => {
	delete self.ext.box;
};
export const delForeignBox = () => {
	delete self.foreign.box;
};
export const delForeignX = () => {
	delete self.foreign.box.inner.__x;
};
export const delOwnPrivate = () => {
	delete self.ns.spare.__own;
};
export const plantLate = () => {
	self.ns.deep.__late = () => "late";
};
export const repForeignBox = () => {
	self.foreign.box = { mine: 1 };
};
export const delForeignP = () => {
	delete self.foreign.box.p;
};
export const delForeignPlain = () => {
	delete self.foreign.plain;
};
export const delGen = () => {
	delete self.gen;
};
export const delGenoObj = () => {
	delete self.geno.obj;
};
export const delDual = () => {
	delete self.ns.dual;
};
export const delNest = () => {
	delete self.ext.nest;
};
export const addLeafNu = () => {
	self.ns.leaf.nu = 1;
	return "done";
};
export const freezeForeignPl = () => {
	Object.freeze(self.foreign.pl);
	return "done";
};
export const addForeignPlNu = () => {
	self.foreign.pl.nu = 1;
	return "done";
};
export const addForeignPlANu = () => {
	self.foreign.pl.a.nu = 1;
	return "done";
};
export const delForeignSelfnCfg = () => {
	delete self.foreign.selfn.cfg;
	return "done";
};
export const putForeignSelfnCfg = () => {
	self.foreign.selfn.cfg = { written: 1 };
	return "done";
};
export const repDualLabel = () => {
	self.ns.dual.label = "replaced";
	return "done";
};
export const delForeignNest = () => {
	delete self.foreign.nest;
};
export const writeProtoSecret = () => {
	self.shapes2.Foo.prototype.hiSecret = () => "EVIL";
	return self.shapes2.Foo.prototype.hiSecret();
};
export const writeGivenProtoSecret = () => {
	const proto = self.shapes2.give();
	proto.hiSecret = () => "EVIL";
	return self.shapes2.Foo.prototype.hiSecret();
};
export const readProtoStatic = () => self.shapes2.Foo.prototype.constructor.hiStatic;
export const readHiSecret = () => self.shapes2.Foo.prototype.hiSecret();
export const delForeign = () => {
	delete self.foreign;
};
export const readStatic = () => self.shapes2.Foo.hiStatic;
export const writeFooOX = () => {
	self.o.Foo.oX.v = 2;
	return self.o.Foo.oX.v;
};
export const delDualObj = () => {
	delete self.ns.dual.obj;
};
