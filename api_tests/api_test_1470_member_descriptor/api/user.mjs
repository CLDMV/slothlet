/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1470_member_descriptor/api/user.mjs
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
import { keepHalvesOf, probeOf, runGivenGetOf, runGivenSetOf } from "../lib/probes.mjs";

/**
 * The `user` module of the member-descriptor fixture: the rules refuse it the accessors `shop.total`, `shop.fixed`
 * and `shop.late`, and its probes report what the refused routes answer it.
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

/** Take the halves of the accessor's own description. @param {string} [key] - The accessor's key. @returns {object} Whether a description was given, and its halves. */
export function keepHalves(key = "total") {
	return keepHalvesOf(self.shop, key);
}

/** Take the getter of a member of this module's own node, as this module's describe hands it out. @param {string} key - The member. @returns {function|null} The getter, or null when the member holds none. */
export function takeOwnHalf(key) {
	return Object.getOwnPropertyDescriptor(self.user, key)?.get ?? null;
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

/** Run what another module's code hands over, inside this module's call (#597). @param {function} cb - The code to run. @returns {*} What it gave. */
export function back(cb) {
	return cb();
}

/** Read the member the host copied onto this node, as this module's read. @returns {string} What the read answered. */
export function readOwnCp() {
	try {
		return String(self.user.cp);
	} catch (error) {
		return error?.code ?? "threw";
	}
}

/** Have `shop` define its accessor's own description back on its own object, inside this module's call. @returns {string} Whether it was taken. */
export function adoptShopSelf() {
	return self.shop.takeBack();
}

/** Run one of the shared probes as this module's own call (#597). @param {string} name - The probe's name. @param {...*} args - Its arguments. @returns {*} What it gave. */
export function call(name, ...args) {
	return kit[name](self, ...args);
}

/** Take the member's own description as this module sees it, so a probe can put it on another node. @returns {string} Whether it was taken. */
export function takeTotal() {
	globalThis[Symbol.for("t2482.userDesc")] = Object.getOwnPropertyDescriptor(self.shop, "total");
	return "taken";
}

/** Keep the halves of `shop.total`'s description under this module's own symbol, so a probe runs them as whoever they reach (#1470). @returns {string} Whether they were kept. */
export function keepTotalHalves() {
	const described = Object.getOwnPropertyDescriptor(self.shop, "total");
	globalThis[Symbol.for("t2482.userKept")] = { get: described.get, set: described.set };
	return "kept";
}
