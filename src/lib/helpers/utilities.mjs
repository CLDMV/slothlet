/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/helpers/utilities.mjs
 *	@Date: 2025-12-30T19:29:09-08:00 (1767151749)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T13:36:47-08:00 (1797975407)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview General utility functions
 * @module @cldmv/slothlet/helpers/utilities
 * @internal
 * @package
 */

import { ComponentBase } from "#factories/component-base";
import {
	Arrays,
	Date,
	DateMethods,
	FunctionMethods,
	mapList,
	Math,
	NumberMethods,
	Objects,
	StringMethods,
	Uint32Array
} from "#helpers/intrinsics";
import { cloneTakingViews } from "#helpers/clone-context";
import { asNoRunWork } from "#helpers/flow-stores";
import { checkFrameworkScript } from "#helpers/framework-hashes";
// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();

/**
 * General utility functions
 * @class Utilities
 * @extends ComponentBase
 * @package
 */
export class Utilities extends ComponentBase {
	static slothletProperty = "utilities";

	/**
	 * Check if value is a plain object
	 * @param {*} obj - Value to check
	 * @returns {boolean} True if plain object
	 * @public
	 */
	isPlainObject(obj) {
		if (typeof obj !== "object" || obj === null) return false;
		const proto = Objects.getPrototypeOf(obj);
		return proto === null || proto === Objects.prototype;
	}

	/**
	 * Deep merge two plain objects recursively.
	 *
	 * Differences from a simple spread:
	 * - Recursively merges nested plain objects rather than replacing them.
	 * - Uses `hasOwnProperty` to skip prototype-chain keys (no prototype pollution).
	 * - Non-plain values (arrays, class instances, primitives) are always copied by
	 *   value from `source`, never merged.
	 * - When `source[key]` is a plain object but `target[key]` is not (or absent),
	 *   the merge starts from `{}` so the returned sub-tree is always a fresh copy.
	 * - If either top-level argument is not a plain object, returns `source` as-is.
	 *
	 * @param {unknown} target - Base object (not mutated).
	 * @param {unknown} source - Source object whose keys are merged in.
	 * @returns {unknown} New merged object, or `source` as-is if either argument is not a plain object.
	 * @public
	 */
	deepMerge(target, source) {
		if (!this.isPlainObject(target) || !this.isPlainObject(source)) {
			return source;
		}

		const result = { ...target };

		for (const key in source) {
			if (Objects.hasOwn(source, key)) {
				if (this.isPlainObject(source[key])) {
					// Recurse: start from target[key] if it's a plain object, otherwise {}
					// so new nested keys in source always produce a fresh copy.
					result[key] = this.deepMerge(this.isPlainObject(target[key]) ? target[key] : {}, source[key]);
				} else {
					result[key] = source[key];
				}
			}
		}

		return result;
	}

	/**
	 * Deep clone a value, handling Proxy objects and functions that `structuredClone`
	 * cannot serialise.
	 *
	 * Strategy:
	 * 1. Try `structuredClone` — fast and spec-correct for plain data.
	 * 2. Fall back to a manual recursive copy for Proxies, callables, and other
	 *    non-serialisable objects. Callables (functions / callable Proxies) are kept
	 *    BY REFERENCE — they cannot be reconstructed from a property copy — while the
	 *    surrounding data is still deep-cloned; errors on individual property clones are
	 *    swallowed and the original reference is retained for that key.
	 *
	 * @param {unknown} obj - Value to clone.
	 * @returns {unknown} Deep clone of `obj`.
	 * @public
	 */
	deepClone(obj) {
		try {
			// Copied as the platform's `structuredClone` copies it, taking slothlet's views as the installed wrapper does.
			return cloneTakingViews(obj);
		} catch {
			// Fallback for Proxy / function / symbol values that structuredClone rejects.
			const objType = typeof obj;
			if (obj === null || (objType !== "object" && objType !== "function")) return obj;
			// Callables (plain functions AND callable Proxies) cannot be reconstructed from a
			// property copy — retain them BY REFERENCE. A live reference in context (an rpc
			// transport, a service handle) is meant to be shared, not cloned (#408). Without
			// this a bare function fell through to the key-copy loop below and became `{}`.
			if (typeof obj === "function") return obj;
			if (obj instanceof Date) return new Date(DateMethods.getTime(obj));
			if (Arrays.isArray(obj)) return mapList(obj, (item) => this.deepClone(item));
			// For callable Proxies and plain objects: clone all enumerable keys.
			const cloned = {};
			for (const key in obj) {
				try {
					cloned[key] = this.deepClone(obj[key]);
				} catch {
					// Keep original reference if an individual property can't be cloned.
					cloned[key] = obj[key];
				}
			}
			return cloned;
		}
	}

	/**
	 * Generate a unique ID: the prefix, the time, and a random part. The random part comes from the platform's
	 * cryptographic generator where there is one, so an ID cannot be worked out from the IDs and random numbers code
	 * running in the process has seen (an instance's reload IDs are made here).
	 * @param {string} [prefix="slothlet"] - What the ID starts with.
	 * @returns {string} Unique identifier
	 * @public
	 * @example
	 * utilities.generateId(); // "slothlet_1790000000000_k3j9x2m1q"
	 * utilities.generateId("slothlet_1790000000000_k3j9x2m1q_reload"); // "slothlet_..._reload_1790000000123_7fz0c1a9d"
	 */
	generateId(prefix = "slothlet") {
		return `${prefix}_${this.clock.now()}_${randomPart()}`;
	}
}

/**
 * The platform's cryptographic random generator (`crypto.getRandomValues`), taken when slothlet loads, before any api
 * file runs; null where there is none.
 * @type {?Function}
 * @private
 */
const RANDOM_VALUES = (() => {
	const crypto = globalThis.crypto;
	return typeof crypto?.getRandomValues === "function" ? FunctionMethods.bind(crypto.getRandomValues, crypto) : null;
})();

/**
 * The random part of an ID: lowercase letters and digits.
 * @returns {string} The random part.
 * @private
 */
function randomPart() {
	if (RANDOM_VALUES === null) return StringMethods.substr(NumberMethods.toString(Math.random(), 36), 2, 9);
	// The platform makes a job for the draw that it reports done only once the job is collected: slothlet's own draw is
	// no work of a run it happens in.
	const words = asNoRunWork(() => RANDOM_VALUES(new Uint32Array(2)));
	return `${NumberMethods.toString(words[0], 36)}${NumberMethods.toString(words[1], 36)}`;
}
