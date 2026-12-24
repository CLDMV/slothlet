/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1921_root_accessor/api/reader.mjs
 *	@Date: 2026-12-23T11:30:00-08:00 (1798054200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T07:07:18-08:00 (1798124838)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

import { descriptorHalfOf, probeDescriptorsOf, probeListOf, probeOf, probeWholeOf } from "../lib/probes.mjs";

/**
 * The `reader` module of the root-accessor fixture: the shared probes run with this module's `self`, plus the
 * kept-half leaves — the descriptor this module last described, kept here so its halves can be run as this
 * module's own functions later.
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

/**
 * Keep the halves of the accessor's own description in this module, answering which it kept.
 * @returns {{kept: boolean, get: boolean, set: boolean}} Whether a description was kept, and which halves it held.
 */
export function keepHalves() {
	const descriptor = Object.getOwnPropertyDescriptor(self, "acc");
	kept = descriptor !== undefined && descriptor !== null ? descriptor : null;
	return {
		kept: kept !== null,
		get: kept !== null && typeof kept.get === "function",
		set: kept !== null && typeof kept.set === "function"
	};
}

/**
 * Run the kept getter with this module's receiver.
 * @returns {string} What it gave, the error code it was refused with, or `"none"` when no getter was kept.
 */
export function runKeptGet() {
	if (kept?.get === undefined) return "none";
	try {
		return "ran:" + String(kept.get.call(self));
	} catch (error) {
		return error?.code ?? "threw";
	}
}

/**
 * Run the kept setter with this module's receiver.
 * @returns {string} What it did, the error code it was refused with, or `"none"` when no setter was kept.
 */
export function runKeptSet() {
	if (kept?.set === undefined) return "none";
	try {
		kept.set.call(self, 5);
		return "ran";
	} catch (error) {
		return error?.code ?? "threw";
	}
}

/** The descriptor this module kept, or null while none is. */
let kept = null;

/** Read the accessor's getter from its description twice. @returns {{moduleHalf: function|null, sameAsBefore: boolean}} The half, and whether both reads named it. */
export function descriptorHalf() {
	return descriptorHalfOf(self);
}
