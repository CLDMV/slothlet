/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1470_member_descriptor/lib/probes.mjs
 *	@Date: 2026-12-27T00:00:00+00:00 (1798329600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T03:38:41+00:00 (1798429121)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The probes the fixture's modules share, each handed the view of the node that holds the accessor and
 * the accessor's key: what the read, the assignment, the description, the taken halves and the lookup halves did. A
 * probe never reads the counter itself; the accessor's getter answers it, so what the probes report is what the
 * accessor did (see `shop.mjs`).
 * @module api_tests/api_test_1470_member_descriptor/lib/probes
 */

/** The value the assignment probes write, so the getter's answer after it is known. */
const WRITTEN = 5;

/**
 * Read the member, assign it, describe it and run what the description and the lookups hold, reporting what each did.
 * Each answer is what the probe got back, the code it was refused with, or `"absent"` when the route held no half.
 * @param {object} holder - The node view that holds the accessor (`self.shop`).
 * @param {string} key - The accessor's key.
 * @returns {object} What each route did.
 */
export function probeOf(holder, key) {
	const out = {};
	try {
		out.read = String(holder[key]);
	} catch (error) {
		out.read = error?.code ?? "threw";
	}
	try {
		holder[key] = WRITTEN;
		out.assign = "ran";
	} catch (error) {
		out.assign = error?.code ?? "threw";
	}
	let descriptor;
	try {
		descriptor = Object.getOwnPropertyDescriptor(holder, key);
	} catch (error) {
		out.describe = error?.code ?? "threw";
	}
	out.described = descriptor !== undefined;
	if (descriptor !== undefined) {
		out.holdsGet = typeof descriptor.get === "function";
		out.holdsSet = typeof descriptor.set === "function";
		if (typeof descriptor.get === "function") {
			try {
				out.descGet = "ran:" + String(descriptor.get());
			} catch (error) {
				out.descGet = error?.code ?? "threw";
			}
		}
		if (typeof descriptor.set === "function") {
			try {
				descriptor.set.call(holder, WRITTEN);
				out.descSet = "ran";
			} catch (error) {
				out.descSet = error?.code ?? "threw";
			}
		}
	}
	for (const [name, lookup] of [
		["lookupGet", "__lookupGetter__"],
		["lookupSet", "__lookupSetter__"]
	]) {
		try {
			const half = holder[lookup](key);
			if (typeof half !== "function") out[name] = "absent";
			else if (lookup === "__lookupGetter__") {
				try {
					out[name] = "ran:" + String(half());
				} catch (error) {
					out[name] = error?.code ?? "threw";
				}
			} else {
				try {
					half(WRITTEN);
					out[name] = "ran";
				} catch (error) {
					out[name] = error?.code ?? "threw";
				}
			}
		} catch (error) {
			out[name] = error?.code ?? "threw";
		}
	}
	return out;
}

/**
 * Take the accessor's halves out of the module's own description and hand them back, so the caller of the probe —
 * the host, or another module — holds them as its own functions and can run them later (#1470).
 * @param {object} holder - The node view that holds the accessor.
 * @param {string} key - The accessor's key.
 * @returns {{kept: boolean, get: function|null, set: function|null}} Whether a description was given, and the halves
 *   it held.
 */
export function keepHalvesOf(holder, key) {
	const descriptor = Object.getOwnPropertyDescriptor(holder, key);
	if (descriptor === undefined) return { kept: false, get: null, set: null };
	return {
		kept: true,
		get: typeof descriptor.get === "function" ? descriptor.get : null,
		set: typeof descriptor.set === "function" ? descriptor.set : null
	};
}

/**
 * Run a getter handed to this module by whoever kept it, with no receiver of its own.
 * @param {function} getter - The getter to run.
 * @returns {string} What it gave, or the code it was refused with.
 */
export function runGivenGetOf(getter) {
	if (typeof getter !== "function") return "none";
	try {
		return "ran:" + String(getter());
	} catch (error) {
		return error?.code ?? "threw";
	}
}

/**
 * Run a setter handed to this module by whoever kept it, on the module's own view of the holder.
 * @param {function} setter - The setter to run.
 * @param {object} holder - The node view the setter is run on.
 * @returns {string} What it did, or the code it was refused with.
 */
export function runGivenSetOf(setter, holder) {
	if (typeof setter !== "function") return "none";
	try {
		setter.call(holder, WRITTEN);
		return "ran";
	} catch (error) {
		return error?.code ?? "threw";
	}
}

/**
 * Take the half of an accessor's own description from library code, inside a call of the module given when told to,
 * so both takes of a probe run in code that is no module's own leaf (#597).
 * @param {object} shop - The node view that holds the accessor (`self.shop`).
 * @param {object} user - The module whose call to run the take inside.
 * @param {string} where - `"user"` to take inside a call of `user`, anything else to take with no call of another
 *   module around it.
 * @returns {function|null} The half taken, or null when the description held none.
 */
export function takeHalfThrough(shop, user, where) {
	if (where === "user") {
		let half = null;
		user.back(() => {
			half = Object.getOwnPropertyDescriptor(shop, "total").get;
		});
		return half;
	}
	return Object.getOwnPropertyDescriptor(shop, "total").get;
}
