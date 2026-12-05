/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_namespace_brand_values/lib/probes.mjs
 *	@Date: 2026-12-01T08:13:19-08:00 (1796141599)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T08:28:44-08:00 (1796142524)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Plain probes for the namespace brand-values suite, run on the values the host puts in the framework's
 * namespace (`slothlet.diag.reference`): a `Map` with a function key, a `Set`, and a `Uint8Array`. Each probe runs as a
 * brand call (`Map.prototype.has.call(store, k)`) and through the member path (`store.has(k)`). The same probes run on
 * the plain values (the twin).
 * @module api_test_namespace_brand_values.lib.probes
 */

/** The `%TypedArray%` intrinsic. */
const TypedArray = Object.getPrototypeOf(Uint8Array);

/**
 * Run `fn` and report its answer, or the code of the error it threw.
 * @param {function(): *} fn - The probe.
 * @returns {{value: *}|{error: string}} The outcome.
 */
export function attempt(fn) {
	try {
		return { value: fn() };
	} catch (error) {
		return { error: error?.code ?? error?.name };
	}
}

/**
 * The values the host puts in the namespace, fresh.
 * @returns {{store: Map, bag: Set, bytes: Uint8Array}} The values.
 */
export function makeValues() {
	return {
		store: new Map([
			[function key() {}, "k"],
			["plain", 1]
		]),
		bag: new Set([1, 2]),
		bytes: new Uint8Array([1, 2, 3])
	};
}

/**
 * Run every probe on the values as the caller holds them.
 * @param {{store: Map, bag: Set, bytes: Uint8Array}} values - The values.
 * @returns {Record<string, object>} Each probe's outcome.
 */
export function probe({ store, bag, bytes }) {
	return {
		// A key the map holds, handed back by its own iteration, finds its entry.
		brandKeyFound: attempt(() => {
			const key = [...Map.prototype.keys.call(store)].find((k) => typeof k === "function");
			return [Map.prototype.has.call(store, key), Map.prototype.get.call(store, key)];
		}),
		memberKeyFound: attempt(() => {
			const key = [...store.keys()].find((k) => typeof k === "function");
			return [store.has(key), store.get(key)];
		}),
		forEachKeyFound: attempt(() => {
			let found = null;
			Map.prototype.forEach.call(store, (_value, key) => {
				if (typeof key === "function") found = Map.prototype.has.call(store, key);
			});
			return found;
		}),
		// A copy the call makes is the caller's own, to change as it likes.
		brandUnionCopy: attempt(() => {
			const copy = Set.prototype.union.call(bag, new Set([9]));
			Set.prototype.add.call(copy, 7);
			return [...copy].sort((a, b) => a - b);
		}),
		memberUnionCopy: attempt(() => {
			const copy = bag.union(new Set([9]));
			copy.add(7);
			return [...copy].sort((a, b) => a - b);
		}),
		brandSliceCopy: attempt(() => {
			const copy = TypedArray.prototype.slice.call(bytes);
			TypedArray.prototype.fill.call(copy, 5);
			copy[0] = 0;
			return [...copy];
		}),
		memberSliceCopy: attempt(() => {
			const copy = bytes.slice();
			copy.fill(5);
			copy[0] = 0;
			return [...copy];
		}),
		brandMapCopy: attempt(() => {
			const copy = TypedArray.prototype.map.call(bytes, (n) => n * 2);
			copy[0] = 0;
			return [...copy];
		}),
		// The bytes themselves, and a part of them that shares their memory, are not the caller's to change.
		brandSubarrayWrite: attempt(() => {
			const part = TypedArray.prototype.subarray.call(bytes, 0, 1);
			TypedArray.prototype.fill.call(part, 5);
			return [...bytes];
		}),
		memberSubarrayWrite: attempt(() => {
			bytes.subarray(0, 1).fill(5);
			return [...bytes];
		})
	};
}
