/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1470_member_descriptor/lib/probes.mjs
 *	@Date: 2026-12-27T00:00:00+00:00 (1798329600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T07:10:06+00:00 (1798441806)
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

/**
 * The probes a definition or a copy made through a module's own call is checked with: each answers what the probe
 * got back, the code it was refused with, `"undef"` when it answered nothing, or `"object"` when it answered an
 * object, so a row can pin the cells a definition and a copy take. Each is run inside a call of the module that
 * hands it over, as that module's own code (#597).
 */

/** What a probe's answer prints as. @param {*} value - The answer. @returns {string} Its printed form. */
function shown(value) {
	if (value === undefined) return "undef";
	if (value === null) return "null";
	return typeof value === "object" ? "object" : String(value);
}

/** What a refused probe reports. @param {unknown} error - What it threw. @returns {string} `"DENIED"` for a refusal, its code otherwise, or `"threw"`. */
function refused(error) {
	return error?.code === "PERMISSION_DENIED" ? "DENIED" : (error?.code ?? `${error?.name}: ${String(error?.message).slice(0, 60)}`);
}

/** The view at a path of the root the probe was handed. @param {object} root - The root (`self`). @param {string} path - The dot path, `""` for the root. @returns {*} The view. */
export function at(root, path) {
	return path === "" ? root : path.split(".").reduce((holder, key) => holder[key], root);
}

/** Read a member of the view at a path, as the module's own read. @param {object} root - The root. @param {string} path - The dot path. @param {string|symbol} key - The member. @returns {string} What the read answered. */
export function rd(root, path, key) {
	try {
		return shown(at(root, path)[key]);
	} catch (error) {
		return refused(error);
	}
}

/** Assign a member of the view at a path, as the module's own write. @param {object} root - The root. @param {string} path - The dot path. @param {string|symbol} key - The member. @param {*} value - The value to write. @returns {string} What the write did. */
export function wr(root, path, key, value) {
	try {
		at(root, path)[key] = value;
		return "ran";
	} catch (error) {
		return refused(error);
	}
}

/** Describe a member of the view at a path and run the getter it holds, as the module's own read. @param {object} root - The root. @param {string} path - The dot path. @param {string|symbol} key - The member. @returns {string} What the description and its getter answered. */
export function dg(root, path, key) {
	try {
		const descriptor = Object.getOwnPropertyDescriptor(at(root, path), key);
		if (descriptor === undefined) return "nodesc";
		return descriptor.get === undefined ? "data" : shown(descriptor.get());
	} catch (error) {
		return refused(error);
	}
}

/** Describe a member of the view at a path and run the setter it holds, as the module's own write. @param {object} root - The root. @param {string} path - The dot path. @param {string|symbol} key - The member. @param {*} [value] - The value the setter writes. @returns {string} What the description's setter answered. */
export function ds(root, path, key, value = 9) {
	try {
		const descriptor = Object.getOwnPropertyDescriptor(at(root, path), key);
		if (descriptor === undefined) return "nodesc";
		if (descriptor.set === undefined) return "data";
		descriptor.set(value);
		return "ran";
	} catch (error) {
		return refused(error);
	}
}

/** Copy a member of the view at one path onto the view at another, as the module's own definition. @param {object} root - The root. @param {string} from - The dot path to copy from. @param {string|symbol} fromKey - The member to copy. @param {string} to - The dot path to copy onto. @param {string|symbol} key - The key to copy it to. @returns {string} What the copy did. */
export function copy(root, from, fromKey, to, key) {
	try {
		Object.defineProperty(at(root, to), key, Object.getOwnPropertyDescriptor(at(root, from), fromKey));
		return "ok";
	} catch (error) {
		return refused(error);
	}
}

/** Define a fresh getter that reads the root's `shop.total` on the view at a path, as the module's own definition. @param {object} root - The root. @param {string} path - The dot path. @returns {string} Whether the definition held the getter as written, and what the member reads. */
export function deff(root, path) {
	try {
		const getter = () => root.shop.total;
		Object.defineProperty(at(root, path), "f", { get: getter, enumerable: true, configurable: true });
		const held = Object.getOwnPropertyDescriptor(at(root, path), "f");
		return (held.get === getter) + " " + rd(root, path, "f");
	} catch (error) {
		return refused(error);
	}
}

/** Assign a member on an object that inherits from the view at a path, and read it back there. @param {object} root - The root. @param {string} path - The dot path. @param {string|symbol} key - The member. @param {*} value - The value to write. @returns {string} What the object reads. */
export function inherit(root, path, key, value) {
	try {
		const child = Object.create(at(root, path));
		child[key] = value;
		return shown(child[key]);
	} catch (error) {
		return refused(error);
	}
}

/** Close (seal) the view at a path, as the module's own write. @param {object} root - The root. @param {string} path - The dot path. @returns {string} What the closing did. */
export function close(root, path) {
	try {
		Object.seal(at(root, path));
		return "ok";
	} catch (error) {
		return refused(error);
	}
}
