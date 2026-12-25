/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1921_root_accessor/api/reader.mjs
 *	@Date: 2026-12-23T11:30:00-08:00 (1798054200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T15:51:24-08:00 (1798242684)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

import { describedHalvesOf, descriptorHalfOf, listingsOf, probeDescriptorsOf, probeListOf, probeOf, probeWholeOf } from "../lib/probes.mjs";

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

/** Describe the accessor through `self`, once. @returns {boolean} Whether the root holds it. */
export function hasOwnAcc() {
	return Object.hasOwn(self, "acc");
}

/** The `api` this module was last handed by `diag.api()`, kept so it can be read after the root changes. */
let keptApi = null;

/** Keep the `api` `diag.api()` hands this module. @returns {boolean} True. */
export function keepDiagApi() {
	keptApi = self.slothlet.diag.api();
	return true;
}

/**
 * Describe an accessor through `self`, through the `api` `diag.api()` hands this module, or through the one it kept,
 * and run the halves the description holds.
 * @param {"self"|"diag"|"kept"} from - Which of the three is described.
 * @param {string} [symbol] - The registered symbol's name, for a symbol-keyed accessor.
 * @returns {{get: string, set: string}} What each half did.
 */
export function halvesOf(from, symbol) {
	const view = from === "self" ? self : from === "kept" ? keptApi : self.slothlet.diag.api();
	return describedHalvesOf(view, symbol === undefined ? "acc" : Symbol.for(symbol));
}

/**
 * List the root the ways a listing lists it, through `self` or through the `api` of `diag.api()`.
 * @param {"self"|"diag"|"kept"} from - Which is listed.
 * @returns {{keys: string, spread: string, forIn: string, hasOwn: string, frozen: string, sealed: string, extensible: string}}
 *   What each answered.
 */
export function listingOf(from) {
	const view = from === "self" ? self : from === "kept" ? keptApi : self.slothlet.diag.api();
	return listingsOf(view);
}

/**
 * Write `acc` through the `api` `diag.api()` hands this module.
 * @returns {string} What the write did.
 */
export function assignThroughDiag() {
	try {
		self.slothlet.diag.api().acc = 5;
		return "ran";
	} catch (error) {
		return error?.code ?? "threw";
	}
}

/**
 * Write `acc` through `self` in a run opened in a run of the same isolation.
 * @param {"full"|"partial"} isolation - The isolation of both runs.
 * @returns {Promise<string>} What the write did.
 */
export function assignInNestedRun(isolation) {
	const write = () => {
		try {
			self.acc = 5;
			return "ran";
		} catch (error) {
			return error?.code ?? error?.name ?? "threw";
		}
	};
	const inner = () => self.slothlet.context.scope({ context: {}, isolation, fn: write });
	return self.slothlet.context.scope({ context: {}, isolation, fn: inner });
}

/** Ask only for the descriptions and the listings that read no value. @returns {boolean} True. */
export function describeOnly() {
	Object.keys(self);
	Object.hasOwn(self, "acc");
	Object.getOwnPropertyDescriptor(self, "acc");
	return true;
}

/**
 * Define a fixed accessor at the root through the `api` `diag.api()` hands this module, and list that api after it.
 * @param {PropertyDescriptor} descriptor - The accessor's halves, held non-configurable.
 * @returns {{defined: string, listed: boolean, own: boolean}} What the definition did, whether the member is listed,
 *   and whether the description holds the getter it named.
 */
export function defineFixedThroughDiag(descriptor) {
	const view = self.slothlet.diag.api();
	let defined = "ok";
	try {
		Object.defineProperty(view, "pinned", { ...descriptor, enumerable: true, configurable: false });
	} catch (error) {
		defined = error?.name ?? "threw";
	}
	return {
		defined,
		listed: Object.keys(view).includes("pinned"),
		own: Object.getOwnPropertyDescriptor(view, "pinned")?.get === descriptor.get
	};
}

/**
 * Give an accessor its own description back, through `self` or through the `api` `diag.api()` hands this module.
 * @param {"self"|"diag"} from - Which of the two describes the accessor and takes the definition.
 * @returns {string} `"ok"`, or the name of the error the definition threw.
 */
export function defineAsDescribed(from) {
	const view = from === "self" ? self : self.slothlet.diag.api();
	try {
		Object.defineProperty(view, "acc", Object.getOwnPropertyDescriptor(view, "acc"));
		return "ok";
	} catch (error) {
		return error?.name ?? "threw";
	}
}
