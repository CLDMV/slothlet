/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1921_root_accessor/api/other.mjs
 *	@Date: 2026-12-23T11:30:00-08:00 (1798054200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T16:25:07-08:00 (1798244707)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

import { describedHalvesOf, descriptorHalfOf, probeDescriptorsOf, probeListOf, probeOf, probeWholeOf } from "../lib/probes.mjs";

/**
 * The `other` module of the root-accessor fixture: the shared probes run with this module's `self`. Each answers
 * what the read, the descriptions, the listings and the accessor's halves did for the reader that runs it.
 */

/** Describe the accessor and answer every field its description holds. @returns {object} The fields, or `{ described: false }`. */
export function probeWhole() {
	return probeWholeOf(self);
}

/** Describe the accessor the plural form answers. @returns {object} The plural form's fields, or `{ described: false }`. */
export function probeDescriptors() {
	return probeDescriptorsOf(self);
}

/** List the accessor the ways a listing lists it. @returns {{keys: string, spread: string, stringify: string, ownKeys: string}} What each did. */
export function probeList() {
	return probeListOf(self);
}

/** Read `self.acc` and run the halves of its own descriptor. @returns {{read: string, get: string, set: string}} What each did. */
export function probe() {
	return probeOf(self);
}

/** Read the accessor's getter from its description twice. @returns {{moduleHalf: function|null, sameAsBefore: boolean}} The half, and whether both reads named it. */
export function descriptorHalf() {
	return descriptorHalfOf(self);
}

/** Run the halves of the description of `self.acc`. @returns {{get: string, set: string}} What each half did. */
export function halves() {
	return describedHalvesOf(self, "acc");
}

/**
 * Write `acc` through `self`, and through an object that inherits from it.
 * @returns {{direct: string, inherited: string}} What each write did.
 */
export function writes() {
	const write = (target) => {
		try {
			target.acc = 5;
			return "ran";
		} catch (error) {
			return error?.code ?? error?.name;
		}
	};
	return { direct: write(self), inherited: write(Object.create(self)) };
}

/** Write `own` through `self`. @returns {string} What the write did. */
export function writeOwn() {
	try {
		self.own = 5;
		return "ran";
	} catch (error) {
		return error?.code ?? error?.name;
	}
}

/** Run the halves of the description of `self.own`. @returns {{get: string, set: string}} What each half did. */
export function ownHalves() {
	return describedHalvesOf(self, "own");
}

/**
 * Write `acc` through a view this module is handed, and through an object that inherits from it.
 * @param {object} view - The view.
 * @returns {{direct: string, inherited: string}} What each write did.
 */
export function writesThrough(view) {
	const write = (target) => {
		try {
			target.acc = 5;
			return "ran";
		} catch (error) {
			return error?.code ?? error?.name;
		}
	};
	return { direct: write(view), inherited: write(Object.create(view)) };
}
