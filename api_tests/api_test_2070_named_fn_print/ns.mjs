/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2070_named_fn_print/ns.mjs
 *	@Date: 2026-12-22T05:11:07-08:00 (1797945067)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T14:19:36+00:00 (1798035576)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import util from "node:util";
import { self } from "@cldmv/slothlet/runtime";

let calls = 0;
let getterRuns = 0;

class C {
	constructor() {
		this.fn = () => {
			calls++;
			return 1;
		};
		this.fn.extra = "E";
		// The shapes a print must carry as the plain member carries them: a function of each kind, one with a getter
		// member, one with a non-enumerable own member, one with nested members, and a class that extends another.
		this.afn = async function afn() {};
		this.afn.tag = "A";
		this.gen = function* gen() {};
		this.gen.tag = "G";
		this.K = class K extends Base {};
		this.np = Object.setPrototypeOf(function np() {}, null);
		this.nf = function nf(___a, ___b) {};
		Object.defineProperty(this.nf, "hidden", { value: "H", enumerable: false });
		this.gfn = function gfn() {};
		Object.defineProperty(this.gfn, "g", {
			get() {
				getterRuns++;
				return "G";
			},
			set() {},
			enumerable: true
		});
		this.wfn = function wfn() {};
		this.wfn.inner = function inner() {};
		this.wfn.obj = { deep: 1 };
	}
}

class Base {}

const instance = new C();

export default instance;

export function show() {
	return { mod: util.inspect(self.ns), fn: util.inspect(self.ns.fn) };
}

export function showRun() {
	return { mod: util.inspect(self.ns), fn: util.inspect(self.ns.fn) };
}

export function count() {
	return calls;
}

export function getterCount() {
	return getterRuns;
}
