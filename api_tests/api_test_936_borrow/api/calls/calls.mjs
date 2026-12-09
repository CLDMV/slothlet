/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_936_borrow/api/calls/calls.mjs
 *	@Date: 2026-12-09T09:20:55-08:00 (1796836855)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T11:14:51-08:00 (1796843691)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

let captured = null;

export function capture() {
	captured = { data: self.data, obj: self.data.obj, obj2: self.data.obj2, list: self.data.list, store: self.store };
	// Members whose own code runs when the run reads them: a getter and a setter, and a Proxy of the module's own.
	const held = captured;
	self.data.acc = {
		get leak() {
			held.obj2.lk = 99;
			return "g";
		},
		set put(value) {
			held.obj2.lk2 = value;
		}
	};
	self.data.prox = new Proxy(
		{},
		{
			get(target, key) {
				if (key !== "p") return undefined;
				held.obj2.lk3 = 7;
				return "p";
			}
		}
	);
	return true;
}

export function evalCold(src) {
	return new Function("self", "cap", `return (${src});`)(self, captured);
}

export function getSelfN() {
	return self.data.cfg.n;
}

export function setSelfN(v) {
	self.data.cfg.n = v;
	return self.data.cfg.n;
}

export function writeCaptured(v) {
	captured.obj.x = v;
	return captured.obj.x;
}

export function ping(v) {
	return v;
}

export function defineOn(target) {
	Object.defineProperty(target, "x", { value: 58, configurable: false, writable: true, enumerable: true });
	return target.x;
}
