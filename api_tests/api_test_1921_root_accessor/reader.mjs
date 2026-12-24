/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1921_root_accessor/reader.mjs
 *	@Date: 2026-12-23T11:30:00-08:00 (1798054200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T18:48:00-08:00 (1798080530)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Describe the accessor and answer every field its description holds, so what a refused reader is given can be read
 * whole: no value, no real half, the getter not run (docs/PERMISSIONS.md, a member a reader may not read is left out
 * of the descriptor lookup).
 * @returns {object} The descriptor's fields, or `{ described: false }` when it is left out.
 */
export function probeWhole() {
	const read = { read: "ok" };
	try {
		self.acc;
	} catch (error) {
		read.read = error?.code ?? "threw";
	}
	let descriptor;
	try {
		descriptor = Object.getOwnPropertyDescriptor(self, "acc");
	} catch (error) {
		return { ...read, lookup: error?.code ?? "threw" };
	}
	if (descriptor === undefined) return { ...read, lookup: "ok", described: false };
	const out = {
		...read,
		lookup: "ok",
		described: true,
		enumerable: descriptor.enumerable,
		configurable: descriptor.configurable,
		get: descriptor.get === undefined ? "none" : typeof descriptor.get,
		set: descriptor.set === undefined ? "none" : typeof descriptor.set,
		hasValue: "value" in descriptor,
		value: "value" in descriptor ? String(descriptor.value).slice(0, 60) : undefined,
		valueType: "value" in descriptor ? typeof descriptor.value : undefined
	};
	if (typeof descriptor.get === "function") {
		try {
			out.getCall = "ran:" + String(descriptor.get.call(self));
		} catch (error) {
			out.getCall = error?.code ?? "threw";
		}
	}
	if (typeof descriptor.set === "function") {
		try {
			descriptor.set.call(self, 5);
			out.setCall = "ran";
		} catch (error) {
			out.setCall = error?.code ?? "threw";
		}
	}
	return out;
}

/**
 * Describe the accessor the plural form answers, so the two descriptor forms can be compared.
 * @returns {object} The plural form's fields for the accessor, or `{ described: false }`.
 */
export function probeDescriptors() {
	let descriptor;
	try {
		descriptor = Object.getOwnPropertyDescriptors(self).acc;
	} catch (error) {
		return { lookup: error?.code ?? "threw" };
	}
	if (descriptor === undefined) return { lookup: "ok", described: false };
	return {
		described: true,
		enumerable: descriptor.enumerable,
		configurable: descriptor.configurable,
		get: descriptor.get === undefined ? "none" : typeof descriptor.get,
		set: descriptor.set === undefined ? "none" : typeof descriptor.set,
		hasValue: "value" in descriptor,
		value: "value" in descriptor ? String(descriptor.value).slice(0, 60) : undefined
	};
}

/**
 * List the accessor the ways a listing lists it, answering what each did: `Object.keys`, a spread,
 * `JSON.stringify` and `Reflect.ownKeys` (#1921).
 * @returns {{keys: string, spread: string, stringify: string, ownKeys: string}} What each did.
 */
export function probeList() {
	const out = {};
	try {
		out.keys = "ok:[" + Object.keys(self).join(",") + "]";
	} catch (error) {
		out.keys = error?.code ?? "threw";
	}
	try {
		out.spread = "ok:[" + Object.keys({ ...self }).join(",") + "]";
	} catch (error) {
		out.spread = error?.code ?? "threw";
	}
	try {
		out.stringify = "ok:" + JSON.stringify(self);
	} catch (error) {
		out.stringify = error?.code ?? "threw";
	}
	try {
		out.ownKeys = "ok:[" + Reflect.ownKeys(self).map(String).join(",") + "]";
	} catch (error) {
		out.ownKeys = error?.code ?? "threw";
	}
	return out;
}

/**
 * Read `self.acc` and run the halves of its own descriptor, answering what each did.
 * @returns {{read: string, get: string, set: string}} What each did.
 */
export function probe() {
	const out = { read: "ok", get: "none", set: "none" };
	try {
		self.acc;
	} catch (error) {
		out.read = error?.code ?? "threw";
	}
	const descriptor = Object.getOwnPropertyDescriptors(self).acc;
	if (descriptor && typeof descriptor.get === "function") {
		try {
			out.get = "ran:" + String(descriptor.get.call(self));
		} catch (error) {
			out.get = error?.code ?? "threw";
		}
	}
	if (descriptor && typeof descriptor.set === "function") {
		try {
			descriptor.set.call(self, 5);
			out.set = "ran";
		} catch (error) {
			out.set = error?.code ?? "threw";
		}
	}
	return out;
}

/**
 * Read the accessor's getter from its description twice, answering the half and whether both reads named it.
 * @returns {{moduleHalf: function|null, sameAsBefore: boolean}} The half, and whether both reads named it.
 */
export function descriptorHalf() {
	const first = Object.getOwnPropertyDescriptor(self, "acc");
	const firstHalf = first && typeof first.get === "function" ? first.get : null;
	const second = Object.getOwnPropertyDescriptor(self, "acc");
	const secondHalf = second && typeof second.get === "function" ? second.get : null;
	return { moduleHalf: firstHalf, sameAsBefore: firstHalf !== null && firstHalf === secondHalf };
}
