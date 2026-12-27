/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1470_member_descriptor/api/user.mjs
 *	@Date: 2026-12-27T00:00:00+00:00 (1798329600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T19:46:59-08:00 (1798343219)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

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

/** Run a getter handed to this module. @param {function} getter - The getter. @returns {string} What it did. */
export function runGivenGet(getter) {
	return runGivenGetOf(getter);
}

/** Run a setter handed to this module. @param {function} setter - The setter. @returns {string} What it did. */
export function runGivenSet(setter) {
	return runGivenSetOf(setter, self.shop);
}
