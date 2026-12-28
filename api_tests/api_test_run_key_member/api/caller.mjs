/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_key_member/api/caller.mjs
 *	@Date: 2026-12-27T20:00:00-08:00 (1798430400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T20:00:00-08:00 (1798430400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that uses what a key holds, through `self`.
 * @module api_tests/api_test_run_key_member/api/caller
 */
import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

const redefine = (value) => Object.defineProperty(self.x, "sub", { value, writable: true, enumerable: true, configurable: true });

const OPS = {
	"sum()": () => self.x.sum(1, 2),
	"sub()": () => self.x.sub(),
	"u": () => String(self.x.u),
	"sub.u": () => String(self.x.sub.u),
	"sub.top": () => String(self.x.sub.top),
	"sub.n": () => self.x.sub.n,
	"sub.deep()": () => self.x.sub.deep(),
	"write": () => ((self.x.sub.n = 5), "made"),
	"define": () => (Object.defineProperty(self.x.sub, "n", { value: 5, writable: true, enumerable: true, configurable: true }), "made"),
	"delete": () => (delete self.x.sub.n, "made"),
	"add": () => ((self.x.sub.fresh = 5), "made"),
	"write and read": () => ((self.x.sub.n = 5), self.x.sub.n),
	"String": () => String(self.x.sub).length > 0,
	"bind": () => typeof self.x.sub.bind(null),
	"push": () => self.x.sub.list.push(1) > 0,
	"spread": () => Object.keys({ ...self.x.sub }).includes("n"),
	"names": () => [
		self.x.sub.name,
		self.x.sub.bind(null).name,
		["length", "name", "deep", "n"].map((key) => Reflect.ownKeys(self.x.sub).includes(key))
	],
	"own keys": () => Reflect.ownKeys(self.x.sub).map(String),
	"json": () => JSON.stringify(self.x),
	"el()": () => self.x[2](),
	"el.n": () => self.x[2].n,
	"described": () => Object.getOwnPropertyDescriptor(self.x, "sub").value(),
	"described kept": () => ((d) => d.value())(Object.getOwnPropertyDescriptor(self.x, "sub")),
	"Inner": () => new self.x.Inner().who(),
	"Inner instanceof": () => new self.x.Inner() instanceof self.x.Inner,
	"extends Inner": () => new (class extends self.x.Inner {})().who(),
	"freeze, sub()": () => (Object.freeze(self.x), self.x.sub()),
	"freeze sub": () => (Object.freeze(self.x.sub), Object.isFrozen(self.x.sub)),
	"y()": () => ((self.y = self.x.sub), self.y()),
	"y write": () => ((self.y = self.x.sub), (self.y.n = 7), [self.y.n, self.x.sub.n, self.data.fn.sub.n]),
	"direct write": () => ((self.x.sub.n = 7), [self.x.sub.n, self.data.fn.sub.n]),
	"y read": () => ((self.y = self.x.sub), self.y.n),
	"y.deep()": () => ((self.y = self.x.sub), self.y.deep()),
	"identity": () => [self.slothlet.same(self.x.sub, self.data.fn.sub), self.x.sub === self.x.sub, self.x.sub === self.data.fn.sub],
	"inspect": () => /\bn: 1/.test(util.inspect(self.x)),
	"inspect sub": () => /\bn: 1/.test(util.inspect(self.x.sub)),
	"inspect sub name": () => util.inspect(self.x.sub),
	"handed call": () => self.other.callIt(self.x.sub),
	"handed read": () => self.other.readIt(self.x.sub),
	"handed object": () => self.other.callIt({ go: self.x.sub }),
	"handed y": () => ((self.y = self.x.sub), self.other.callIt(self.y)),
	"handed key": () => self.other.deepIt(self.x),
	"handed keys": () => self.other.keysIt(self.x.sub).includes("top"),
	"keys sub": () => Object.keys(self.x.sub),
	"await sub": () => (async () => typeof (await self.x.sub))(),
	"got()": () => self.x.got(),
	"got.n": () => self.x.got.n,
	"described static": () => typeof Object.getOwnPropertyDescriptor(self.x, "make")?.value,
	"new instanceof": () => new self.x() instanceof self.x,
	"freeze, new instanceof": () => (Object.freeze(self.x), new self.x() instanceof self.x),
	"fix sub": () => (Object.defineProperty(self.x, "sub", { configurable: false, writable: false }), self.x.sub()),
	"fix sub anew": () => (
		Object.defineProperty(self.x, "sub", { value: self.data.fn.tagged, enumerable: true, configurable: false, writable: false }),
		self.x.sub()
	),
	"redefine sub()": () => (redefine(self.data.fn.tagged), self.x.sub()),
	"redefine, handed": () => (redefine(self.data.fn.tagged), self.other.callIt(self.x.sub)),
	"redefine sub.n": () => (redefine(self.data.fn.tagged), self.x.sub.n),
	"redefine own function": () => (redefine(() => 8), self.x.sub()),
	"assign sub()": () => ((self.x.sub = self.data.fn.tagged), self.x.sub()),
	"fix ob": () => (
		Object.defineProperty(self.x, "ob", { value: { k: 1 }, writable: false, enumerable: true, configurable: false }),
		self.x.ob.k
	),
	"keys": () => Object.keys(self.x),
	"frozen": () => Object.isFrozen(self.x),
	"me()": () => self.x.me(),
	"me.n": () => self.x.me.n
};

/**
 * Do one thing with what the key holds.
 * @param {string} name - What to do.
 * @returns {*} The answer, or `!` and the error's code.
 */
export async function op(name) {
	try {
		return await OPS[name]();
	} catch (error) {
		return `!${error.code ?? error.name}`;
	}
}
