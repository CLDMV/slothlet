/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1523_refused_op_proxy_traps/base/host/host.mjs
 *	@Date: 2026-12-30T13:00:17-08:00 (1798664417)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T17:17:09-08:00 (1798679829)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

const log = [];
const trap = {
	get(t, prop, recv) {
		log.push("get:" + String(prop));
		return Reflect.get(t, prop, recv);
	},
	getOwnPropertyDescriptor(t, prop) {
		log.push("gopd:" + String(prop));
		return Reflect.getOwnPropertyDescriptor(t, prop);
	},
	getPrototypeOf(t) {
		log.push("gpo");
		return Reflect.getPrototypeOf(t);
	},
	has(t, prop) {
		log.push("has:" + String(prop));
		return Reflect.has(t, prop);
	},
	isExtensible(t) {
		log.push("isExt");
		return Reflect.isExtensible(t);
	},
	ownKeys(t) {
		log.push("ownKeys");
		return Reflect.ownKeys(t);
	},
	apply(t, thisArg, args) {
		log.push("apply");
		return Reflect.apply(t, thisArg, args);
	}
};
/** A callable the member Proxy fronts. */
const callable = (x) => x + 1;
/** The parent: a callable Proxy member, a frozen Proxy member, a plain member. */
export const parent = {
	fn: new Proxy(callable, trap),
	frozen: new Proxy(Object.freeze({ a: 1, b: 2 }), trap),
	plain: { c: 3 }
};
/** The traps that ran since the last clear. @returns {string[]} The trap log. */
export const trapLog = () => [...log];
/** Clears the trap log. @returns {void} Nothing. */
export const clearLog = () => {
	log.length = 0;
};
