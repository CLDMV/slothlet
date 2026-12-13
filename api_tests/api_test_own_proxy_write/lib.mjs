/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_own_proxy_write/lib.mjs
 *	@Date: 2026-12-12T22:31:33-0800
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T22:31:33-0800
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Shared module for the own-Proxy write rows: a logging Proxy maker and the target shapes.
 * @module api_test_own_proxy_write/lib
 */

export const calls = (globalThis.PXCALLS ??= []);
const T = (globalThis.PXT ??= {});
const names = ["set", "defineProperty", "deleteProperty", "setPrototypeOf", "preventExtensions"];
export const logged = (id, t, over = {}) => {
	T[id] = t;
	return new Proxy(t, {
		...Object.fromEntries(names.map((n) => [n, (...a) => { calls.push(n); return Reflect[n](...a); }])),
		...over
	});
};
export const obj = () => ({ n: 0, _v: 0, set put(v) { this._v = v; }, get v() { return this._v; } });
export class Box {
	n = 0;
	_v = 0;
	set put(v) { this._v = v; }
	get v() { return this._v; }
}
