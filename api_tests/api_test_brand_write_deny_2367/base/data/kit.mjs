/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_brand_write_deny_2367/base/data/kit.mjs
 *	@Date: 2026-12-28T09:10:20-08:00 (1798477820)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:52-08:00 (1798824892)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";
import { shared } from "./__shared.mjs";

export const map = new Map([
	["a", 1],
	["o", { n: 2 }]
]);
export const nums = new Uint8Array([104, 105]);
export const bytes = new Uint8Array([104, 105]);
export const held = { n: 1, o: { n: 2 } };
export const frozen = Object.freeze({ map: new Map([["f", 1]]) });
export const promise = Promise.resolve(41);
export const weak = new WeakRef(map);
export const boxed = Object(42);
export const error = new Error("e");
export const sview = shared;
export const symBox = {};
symBox[Symbol.for("kit.map")] = new Map([["s", 1]]);

export function mine() {
	map.set("own", 1);
	return "ok";
}

export function ownHeld() {
	held.n = 3;
	return held.n;
}

export function hand() {
	return map;
}

export function writeVia(v) {
	v.set("own-via", 1);
}

export function handoff() {
	return (api) => api.data.kit.map.set("cb", 1);
}

export function runIt(fn) {
	fn();
}

export function apiMapSet(api) {
	api.data.kit.map.set("b", 2);
}

export function selfMapSet() {
	self.data.kit.map.set("b", 2);
}

export function apiHeldN(api) {
	api.data.kit.held.n = 3;
}

export function selfHeldN() {
	self.data.kit.held.n = 3;
}
