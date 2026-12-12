/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_upsert_write_gate/lib/upserts.mjs
 *	@Date: 2026-12-01T09:08:11-08:00 (1796144891)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T09:13:07-08:00 (1796145187)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Plain values and steps for the upsert suite: a `Map` and a `WeakMap`, each with one entry, and steps
 * that call `set`, `getOrInsert` and `getOrInsertComputed` on them through the member path (`map.getOrInsert(k, v)`)
 * and as brand calls (`Map.prototype.getOrInsert.call(map, k, v)`), for a key the collection lacks and for one it
 * holds. The same steps run on the plain values (the twin).
 * @module api_test_upsert_write_gate.lib.upserts
 */

/** Whether the running Node has the upsert members on both collections. */
export const UPSERT =
	typeof Map.prototype.getOrInsert === "function" &&
	typeof Map.prototype.getOrInsertComputed === "function" &&
	typeof WeakMap.prototype.getOrInsert === "function" &&
	typeof WeakMap.prototype.getOrInsertComputed === "function";

/**
 * Run `fn` and report its answer, or the code of the error it threw.
 * @param {function(): *} fn - The step.
 * @returns {{value: *}|{error: string}} The outcome.
 */
export function attempt(fn) {
	try {
		return { value: fn() };
	} catch (error) {
		return { error: String(error?.code ?? error?.name ?? typeof error) };
	}
}

/**
 * The values, fresh: the map holds `"k" → 1` and, under `"weakKey"`, the object the weak map holds `→ 1`.
 * @returns {{map: Map, weakMap: WeakMap}} The values.
 */
export function makeValues() {
	const present = { name: "present" };
	return {
		map: new Map([
			["k", 1],
			["weakKey", present]
		]),
		weakMap: new WeakMap([[present, 1]])
	};
}

/**
 * Run every step on the values as the caller holds them, then read back what the values hold.
 * @param {function(): {map: Map, weakMap: WeakMap}} values - Reads the values.
 * @returns {{steps: Record<string, object>, calls: number, state: object}} Each step's outcome, how many times a
 *   `getOrInsertComputed` callback ran, and what the values hold after.
 */
export function run(values) {
	const { map, weakMap } = values();
	const present = map.get("weakKey");
	const fresh = { set: {}, member: {}, brand: {}, memberComputed: {}, brandComputed: {} };
	let calls = 0;
	const compute = (key) => {
		calls++;
		return typeof key === "string" ? key + "!" : 2;
	};
	const steps = {
		"map member set": attempt(() => map.set("viaSet", 1) === map),
		"map brand set": attempt(() => Map.prototype.set.call(map, "viaBrandSet", 1) === map),
		"map member getOrInsert, missing key": attempt(() => map.getOrInsert("member", 2)),
		"map brand getOrInsert, missing key": attempt(() => Map.prototype.getOrInsert.call(map, "brand", 2)),
		"map member getOrInsertComputed, missing key": attempt(() => map.getOrInsertComputed("memberComputed", compute)),
		"map brand getOrInsertComputed, missing key": attempt(() => Map.prototype.getOrInsertComputed.call(map, "brandComputed", compute)),
		"map member getOrInsert, present key": attempt(() => map.getOrInsert("k", 9)),
		"map brand getOrInsert, present key": attempt(() => Map.prototype.getOrInsert.call(map, "k", 9)),
		"map member getOrInsertComputed, present key": attempt(() => map.getOrInsertComputed("k", compute)),
		"map brand getOrInsertComputed, present key": attempt(() => Map.prototype.getOrInsertComputed.call(map, "k", compute)),
		"weak map member set": attempt(() => weakMap.set(fresh.set, 1) === weakMap),
		"weak map member getOrInsert, missing key": attempt(() => weakMap.getOrInsert(fresh.member, 2)),
		"weak map brand getOrInsert, missing key": attempt(() => WeakMap.prototype.getOrInsert.call(weakMap, fresh.brand, 2)),
		"weak map member getOrInsertComputed, missing key": attempt(() => weakMap.getOrInsertComputed(fresh.memberComputed, compute)),
		"weak map brand getOrInsertComputed, missing key": attempt(() =>
			WeakMap.prototype.getOrInsertComputed.call(weakMap, fresh.brandComputed, compute)
		),
		"weak map member getOrInsert, present key": attempt(() => weakMap.getOrInsert(present, 9)),
		"weak map brand getOrInsert, present key": attempt(() => WeakMap.prototype.getOrInsert.call(weakMap, present, 9)),
		"weak map brand getOrInsertComputed, present key": attempt(() => WeakMap.prototype.getOrInsertComputed.call(weakMap, present, compute))
	};
	const state = {
		mapKeys: [...map.keys()].filter((key) => typeof key === "string"),
		mapK: map.get("k"),
		weakMapHas: Object.fromEntries(Object.entries(fresh).map(([name, key]) => [name, weakMap.has(key)])),
		weakMapPresent: weakMap.get(present)
	};
	return { steps, calls, state };
}

/**
 * What the values hold before any step: what a refused caller must leave them holding.
 * @returns {object} The state, shaped as {@link run} reports it.
 */
export function initialState() {
	return {
		mapKeys: ["k", "weakKey"],
		mapK: 1,
		weakMapHas: { set: false, member: false, brand: false, memberComputed: false, brandComputed: false },
		weakMapPresent: 1
	};
}
