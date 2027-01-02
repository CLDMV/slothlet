/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1523_refused_op_proxy_traps/base/owner/owner.mjs
 *	@Date: 2026-12-30T13:00:17-08:00 (1798664417)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T01:00:21-08:00 (1798880421)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

const log = [];
const trap = {
	apply(t, thisArg, args) {
		log.push("apply");
		return Reflect.apply(t, thisArg, args);
	},
	construct(t, args) {
		log.push("construct");
		return Reflect.construct(t, args);
	},
	defineProperty(t, prop, d) {
		log.push("def:" + String(prop));
		return Reflect.defineProperty(t, prop, d);
	},
	deleteProperty(t, prop) {
		log.push("del:" + String(prop));
		return Reflect.deleteProperty(t, prop);
	},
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
	preventExtensions(t) {
		log.push("prevExt");
		return Reflect.preventExtensions(t);
	},
	set(t, prop, v, recv) {
		log.push("set:" + String(prop));
		return Reflect.set(t, prop, v, recv);
	},
	setPrototypeOf(t, p) {
		log.push("spo");
		return Reflect.setPrototypeOf(t, p);
	}
};
/** The module's own Proxy: a forwarding handler over a target with data and a getter. */
const target = {
	s: "v",
	get g() {
		log.push("getter-g");
		return "G";
	}
};
export const p = new Proxy(target, trap);
/** A plain object beside the Proxy's shape, with no `toJSON`. */
export const d = { a: 1, b: "B" };
/** A plain object beside the Proxy's shape, with its own `toJSON`. */
export const dT = { a: 1, b: "B", toJSON: () => "T" };
/** The module's own Proxy over the plain shape, with no `toJSON`. */
export const px = new Proxy({ a: 1, b: "B" }, trap);
/** The module's own Proxy over the plain shape, with a `toJSON`. */
export const pxT = new Proxy({ a: 1, b: "B", toJSON: () => "T" }, trap);
/** The module adds members to its own Proxy's target itself, with none of the stand-in's asks in between. @returns {void} Nothing. */
export const addLate = () => {
	target.toJSON = () => "J2";
	target.late = () => "L";
	Object.setPrototypeOf(target, { then: "DATA" });
};
/** The traps that ran since the last clear. @returns {string[]} The trap log. */
export const trapLog = () => [...log];
/** Clears the trap log. @returns {void} Nothing. */
export const clearLog = () => {
	log.length = 0;
};
/** Whether the Proxy's target is still extensible. @returns {boolean} The answer. */
export const targetExtensible = () => Object.isExtensible(p);
