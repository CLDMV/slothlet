/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_936_borrow/api/calls/calls.mjs
 *	@Date: 2026-12-09T09:20:55-08:00 (1796836855)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T17:26:14-08:00 (1796865974)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

let captured = null;
let noted = 0;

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
	// A setter and a module's own Proxy that count how often they run, and what they write through a captured node.
	self.data.acc2 = {
		set put2(value) {
			held.data.cfg.cnt = (held.data.cfg.cnt ?? 0) + 1;
			noted++;
		}
	};
	self.data.prox2 = new Proxy(
		{},
		{
			set(target, key, value) {
				held.data.cfg.ps = (held.data.cfg.ps ?? 0) + 1;
				target[key] = value;
				return true;
			},
			defineProperty(target, key, descriptor) {
				held.data.cfg.pd = (held.data.cfg.pd ?? 0) + 1;
				return Reflect.defineProperty(target, key, descriptor);
			},
			get(target, key) {
				return key === "ps" || key === "pd" ? held.data.cfg[key] : target[key];
			}
		}
	);
	return true;
}

export function getNoted() {
	return noted;
}

export function writeRoot() {
	captured.obj2.rg = (captured.obj2.rg ?? 0) + 1;
	return captured.obj2.rg;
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

// ---- round 3 probes ----
let bumps = 0;
export function captureMore() {
	const held = captured;
	self.data.acc3 = {
		set boom(value) {
			held.data.cfg.b = (held.data.cfg.b ?? 0) + 1;
			bumps++;
			throw new Error("boom");
		},
		set viaSelf(value) {
			self.data.cfg.s = value;
			bumps++;
		},
		set other(value) {
			held.store.set("o", value);
			held.obj.x = value;
			bumps++;
		}
	};
	// a module Proxy with only a deleteProperty trap (default set honours the receiver)
	self.data.prox3 = new Proxy(
		{ k: 1 },
		{
			deleteProperty(target, key) {
				held.data.cfg.pdel = (held.data.cfg.pdel ?? 0) + 1;
				return Reflect.deleteProperty(target, key);
			}
		}
	);
	// a module Proxy whose traps refuse
	self.data.prox4 = new Proxy(
		{},
		{
			set() {
				bumps++;
				return false;
			},
			defineProperty() {
				bumps++;
				return false;
			},
			deleteProperty() {
				bumps++;
				return false;
			}
		}
	);
	// a module Proxy over a node itself
	self.data.prox5 = new Proxy(held.obj2, {
		set(target, key, value) {
			bumps++;
			return Reflect.set(target, key, value);
		}
	});
	const rev = Proxy.revocable({ r: 1 }, {});
	self.data.prox6 = rev.proxy;
	captured.revoke = rev.revoke;
	return true;
}
export function getBumps() {
	return bumps;
}
export function revoke() {
	captured.revoke();
	return true;
}
export function sameAsSelf(p, key) {
	return [p === self.data[key], p === captured.data[key]];
}
export function writeVia(p, key, value) {
	p[key] = value;
	return p[key];
}
export function rootSelf() {
	return self.data.cfg.n;
}
export function throwing() {
	throw new Error("rg-throw");
}
export async function asyncWrite() {
	captured.obj2.ag = (captured.obj2.ag ?? 0) + 1;
	return captured.obj2.ag;
}

// ---- round 4 probes ----
let rawN = null;
export function getRawN() {
	return rawN;
}
export function captureRound4() {
	const held = captured;
	// a module Proxy whose set trap runs a setter of a node (through a captured node), and one that writes through self
	self.data.proxA = new Proxy(
		{},
		{
			set(target, key, value) {
				held.data.acc2.put2 = value;
				target[key] = value;
				return true;
			}
		}
	);
	self.data.proxV = new Proxy(
		{},
		{
			set(target, key, value) {
				self.data.cfg.sv = value;
				target[key] = value;
				return true;
			}
		}
	);
	// a module Proxy that counts its writes in a node, held also as the module's own value
	rawN = new Proxy(
		{},
		{
			set(target, key, value) {
				held.data.cfg.pn = (held.data.cfg.pn ?? 0) + 1;
				target[key] = value;
				return true;
			}
		}
	);
	self.data.proxN = rawN;
	return true;
}
