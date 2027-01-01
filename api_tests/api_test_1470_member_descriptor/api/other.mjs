/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1470_member_descriptor/api/other.mjs
 *	@Date: 2026-12-27T00:00:00+00:00 (1798329600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:13-08:00 (1798824793)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

import * as kit from "../lib/probes.mjs";
import { keepHalvesOf, probeOf, runGivenGetOf, runGivenSetOf, takeHalfThrough } from "../lib/probes.mjs";

/**
 * The `other` module of the member-descriptor fixture: no rule names it, so it is the reader the rules allow, and its
 * probes report what the allowed routes answer it.
 */

/** Probe every route to the accessor. @returns {object} What each did. */
export function probe() {
	return probeOf(self.shop, "total");
}

/** Probe every route to the module's fixed accessor. @returns {object} What each did. */
export function probeFixed() {
	return probeOf(self.shop, "fixed");
}

/** Probe every route to the accessor the owner defined after boot. @returns {object} What each did. */
export function probeLate() {
	return probeOf(self.shop, "late");
}

/** Probe every route to the class instance's accessor. @returns {object} What each did. */
export function probeBox() {
	return probeOf(self.box, "size");
}

/** Take the member's own description as this module sees it, so a probe can put it on another node. @returns {string} Whether it was taken. */
export function takeTotal() {
	globalThis[Symbol.for("t2482.otherDesc")] = Object.getOwnPropertyDescriptor(self.shop, "total");
	return "taken";
}

/** Take the halves of the accessor's own description. @param {string} [key] - The accessor's key. @returns {object} Whether a description was given, and its halves. */
export function keepHalves(key = "total") {
	return keepHalvesOf(self.shop, key);
}

/** Run a getter handed to this module. @param {function} getter - The getter. @returns {string} What it did. */
export function runGivenGet(getter) {
	return runGivenGetOf(getter);
}

/** Run a setter handed to this module. @param {function} setter - The setter. @returns {string} What it did. */
export function runGivenSet(setter) {
	return runGivenSetOf(setter, self.shop);
}

/** Probe every route to the class instance's accessor that reads a plain module variable. @returns {object} What each did. */
export function probeMark() {
	return probeOf(self.mark, "mark");
}

/** Probe every route to the exported function's own accessor. @returns {object} What each did. */
export function probeFn() {
	return probeOf(self.fnacc, "tag");
}

/** Take the accessor's half through this module's one probe leaf, inside a call of `user` when told to (#597). @param {string} where - `"user"` takes it inside a call of `user`. @returns {function|null} The half taken. */
export function take(where) {
	return takeHalfThrough(self.shop, self.user, where);
}

/** Take the accessor's half with no call of another module around it, and run it as this module's read. @returns {string|object} What the half answered. */
export function alone() {
	return Object.getOwnPropertyDescriptor(self.shop, "total").get();
}

/** Define the accessor back with what this module's description held, enumerable off. @returns {boolean} Whether the definition was taken. */
export function redefineTotal() {
	const descriptor = Object.getOwnPropertyDescriptor(self.shop, "total");
	return Object.defineProperty(self.shop, "total", { ...descriptor, enumerable: false });
}

/** Read the copied member off `user`'s node, as this module's read. @returns {string} What the read answered. */
export function readCp() {
	try {
		return String(self.user.cp);
	} catch (error) {
		return error?.code ?? "threw";
	}
}

/** Run the copied member's getter as this module's own call. @param {Function} get - The getter. @returns {string} What it answered. */
export function runCpHalf(get) {
	return runGivenGetOf(get);
}

/** Run one of the shared probes as this module's own call (#597). @param {string} name - The probe's name. @param {...*} args - Its arguments. @returns {*} What it gave. */
export function call(name, ...args) {
	return kit[name](self, ...args);
}

/** Put an object holding the accessor's own description, as this module's take, onto `obj`. @returns {string} Whether it was stored. */
export function storeViewHolder() {
	const holder = {};
	Object.defineProperty(holder, "cp", Object.getOwnPropertyDescriptor(self.shop, "total"));
	self.obj.holder = holder;
	return "stored";
}

/** Put a plain object holding a copied getter beside a fresh setter at `obj.m`, as this module's take (#1470). @returns {string} Whether it was stored. */
export function mixedM() {
	const holder = {};
	Object.defineProperty(holder, "cp", {
		get: Object.getOwnPropertyDescriptor(self.shop, "total").get,
		set() {},
		enumerable: true,
		configurable: true
	});
	self.obj.m = holder;
	return "stored";
}

/** Put a plain object holding a fresh getter beside a copied setter at `obj.m`, as this module's take (#1470). @returns {string} Whether it was stored. */
export function mixedSetM() {
	const holder = {};
	Object.defineProperty(holder, "cp", {
		get: () => self.shop.total,
		set: Object.getOwnPropertyDescriptor(self.shop, "total").set,
		enumerable: true,
		configurable: true
	});
	self.obj.m = holder;
	return "stored";
}

/** Fix the member `user.f` the host holds, as this module's definition inside a run (#1470): the definition names no half, so the member keeps the getter it held. @returns {string} Whether it was taken. */
export function fixUserF() {
	Object.defineProperty(self.user, "f", { configurable: false });
	return "fixed";
}

/** Give the own description of `user.f` back with `configurable: false`, as this module's definition inside a run (#1470): the definition names the halves the node holds, so the member keeps them. @returns {string} Whether it was taken. */
export function descBackF() {
	const described = Object.getOwnPropertyDescriptor(self.user, "f");
	Object.defineProperty(self.user, "f", { ...described, configurable: false });
	return "fixed";
}
