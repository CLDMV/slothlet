/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1921_root_accessor/lib/probes.mjs
 *	@Date: 2026-12-24T02:20:00-08:00 (1798107600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T13:09:02-08:00 (1798232942)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The probes the fixture's two modules share, each handed the `self` of the module that runs it: what
 * the read, the descriptions, the listings and the accessor's halves did. The leaves keep their own kept-half state
 * (see `reader.mjs`); everything else is here once.
 * @module api_tests/api_test_1921_root_accessor/lib/probes
 */

/**
 * Describe the accessor and answer every field its description holds, so what a refused reader is given can be read
 * whole: no value, and a half that refuses at its call rather than runs (docs/PERMISSIONS.md, an accessor the api
 * root holds is described with halves that decide for the reader).
 * @param {object} view - The `self` of the module that runs the probe.
 * @returns {object} The descriptor's fields, or `{ described: false }` when it is left out.
 */
export function probeWholeOf(view) {
	const read = { read: "ok" };
	try {
		view.acc;
	} catch (error) {
		read.read = error?.code ?? "threw";
	}
	let descriptor;
	try {
		descriptor = Object.getOwnPropertyDescriptor(view, "acc");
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
			out.getCall = "ran:" + String(descriptor.get.call(view));
		} catch (error) {
			out.getCall = error?.code ?? "threw";
		}
	}
	if (typeof descriptor.set === "function") {
		try {
			descriptor.set.call(view, 5);
			out.setCall = "ran";
		} catch (error) {
			out.setCall = error?.code ?? "threw";
		}
	}
	return out;
}

/**
 * Describe the accessor the plural form answers, so the two descriptor forms can be compared.
 * @param {object} view - The `self` of the module that runs the probe.
 * @returns {object} The plural form's fields for the accessor, or `{ described: false }`.
 */
export function probeDescriptorsOf(view) {
	let descriptor;
	try {
		descriptor = Object.getOwnPropertyDescriptors(view).acc;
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
 * @param {object} view - The `self` of the module that runs the probe.
 * @returns {{keys: string, spread: string, stringify: string, ownKeys: string}} What each did.
 */
export function probeListOf(view) {
	const out = {};
	try {
		out.keys = "ok:[" + Object.keys(view).join(",") + "]";
	} catch (error) {
		out.keys = error?.code ?? "threw";
	}
	try {
		out.spread = "ok:[" + Object.keys({ ...view }).join(",") + "]";
	} catch (error) {
		out.spread = error?.code ?? "threw";
	}
	try {
		out.stringify = "ok:" + JSON.stringify(view);
	} catch (error) {
		out.stringify = error?.code ?? "threw";
	}
	try {
		out.ownKeys = "ok:[" + Reflect.ownKeys(view).map(String).join(",") + "]";
	} catch (error) {
		out.ownKeys = error?.code ?? "threw";
	}
	return out;
}

/**
 * Read `view.acc` and run the halves of its own descriptor, answering what each did.
 * @param {object} view - The `self` of the module that runs the probe.
 * @returns {{read: string, get: string, set: string}} What each did.
 */
export function probeOf(view) {
	const out = { read: "ok", get: "none", set: "none" };
	try {
		view.acc;
	} catch (error) {
		out.read = error?.code ?? "threw";
	}
	const descriptor = Object.getOwnPropertyDescriptors(view).acc;
	if (descriptor && typeof descriptor.get === "function") {
		try {
			out.get = "ran:" + String(descriptor.get.call(view));
		} catch (error) {
			out.get = error?.code ?? "threw";
		}
	}
	if (descriptor && typeof descriptor.set === "function") {
		try {
			descriptor.set.call(view, 5);
			out.set = "ran";
		} catch (error) {
			out.set = error?.code ?? "threw";
		}
	}
	return out;
}

/**
 * Read the accessor's getter from its description twice, answering the half and whether both reads named it.
 * @param {object} view - The `self` of the module that runs the probe.
 * @returns {{moduleHalf: function|null, sameAsBefore: boolean}} The half, and whether both reads named it.
 */
export function descriptorHalfOf(view) {
	const first = Object.getOwnPropertyDescriptor(view, "acc");
	const firstHalf = first && typeof first.get === "function" ? first.get : null;
	const second = Object.getOwnPropertyDescriptor(view, "acc");
	const secondHalf = second && typeof second.get === "function" ? second.get : null;
	return { moduleHalf: firstHalf, sameAsBefore: firstHalf !== null && firstHalf === secondHalf };
}

/**
 * Describe one accessor of a view and run the halves the description holds.
 * @param {object} view - The `self`, or the `api` handed to the module.
 * @param {string|symbol} key - The accessor's key.
 * @returns {{get: string, set: string}} What each half did: `"none"` when the description holds none, the error code
 *   or name it was refused with otherwise, `"ran"` when it ran; `"absent"` when there is no description.
 */
export function describedHalvesOf(view, key) {
	const out = { get: "none", set: "none" };
	let descriptor;
	try {
		descriptor = Object.getOwnPropertyDescriptor(view, key);
	} catch (error) {
		return { get: "lookup:" + (error?.code ?? error?.name), set: "lookup:" + (error?.code ?? error?.name) };
	}
	if (descriptor === undefined) return { get: "absent", set: "absent" };
	if (typeof descriptor.get === "function") {
		try {
			descriptor.get.call(view);
			out.get = "ran";
		} catch (error) {
			out.get = error?.code ?? error?.name;
		}
	}
	if (typeof descriptor.set === "function") {
		try {
			descriptor.set.call(view, 5);
			out.set = "ran";
		} catch (error) {
			out.set = error?.code ?? error?.name;
		}
	}
	return out;
}

/**
 * List a view the ways a listing lists it, and ask how closed it is.
 * @param {object} view - The `self`, or the `api` handed to the module.
 * @returns {object} What each answered, `"ok"` or the error code or name.
 */
export function listingsOf(view) {
	const answer = (ask) => {
		try {
			return String(ask());
		} catch (error) {
			return error?.code ?? error?.name;
		}
	};
	return {
		keys: answer(() => Object.keys(view).includes("acc")),
		spread: answer(() => "acc" in { ...view }),
		forIn: answer(() => {
			const names = [];
			for (const name in view) names.push(name);
			return names.includes("acc");
		}),
		hasOwn: answer(() => Object.hasOwn(view, "acc")),
		frozen: answer(() => Object.isFrozen(view)),
		sealed: answer(() => Object.isSealed(view)),
		extensible: answer(() => Object.isExtensible(view))
	};
}
