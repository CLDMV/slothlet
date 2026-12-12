/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_data_view_function_keys/lib/probes.mjs
 *	@Date: 2026-12-01T09:07:17-08:00 (1796144837)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T09:10:33-08:00 (1796145033)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Plain values and probes for the data-view function-key suite: a `Map`, a `Set`, a `WeakMap` and a
 * `WeakSet` that hold functions as keys, members and values. Each probe reads only, and runs through the member path
 * (`map.has(key)`) and as a brand call (`Map.prototype.has.call(map, key)`). The same probes run on the plain values
 * (the twin).
 * @module api_test_data_view_function_keys.lib.probes
 */

/**
 * Run `fn` and report its answer, or the code of the error it threw.
 * @param {function(): *} fn - The probe.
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
 * The values, fresh: one function is a key of the map, the weak map and the weak set and a member of the set; another
 * is stored in the map under two keys and in the weak map.
 * @returns {{map: Map, set: Set, weakMap: WeakMap, weakSet: WeakSet}} The values.
 */
export function makeValues() {
	const key = function key() {};
	const value = function value() {};
	return {
		map: new Map([
			[key, value],
			["named", value]
		]),
		set: new Set([key, "plain"]),
		weakMap: new WeakMap([[key, value]]),
		weakSet: new WeakSet([key])
	};
}

/**
 * Run every probe on the values as the caller holds them.
 * @param {function(): {map: Map, set: Set, weakMap: WeakMap, weakSet: WeakSet}} values - Reads the values.
 * @returns {Record<string, object>} Each probe's outcome.
 */
export function probe(values) {
	const { map, set, weakMap, weakSet } = values();
	// The function key, as the map's own iteration hands it out.
	const mapKey = () => [...map.keys()].find((entry) => typeof entry === "function");
	const setKey = () => [...set].find((entry) => typeof entry === "function");
	return {
		mapMemberHas: attempt(() => map.has(mapKey())),
		mapBrandHas: attempt(() => Map.prototype.has.call(map, mapKey())),
		mapMemberGet: attempt(() => typeof map.get(mapKey())),
		mapBrandGet: attempt(() => typeof Map.prototype.get.call(map, mapKey())),
		// The function stored under two keys reads back as the same function.
		mapMemberValueSame: attempt(() => map.get(mapKey()) === map.get("named")),
		mapBrandValueSame: attempt(() => Map.prototype.get.call(map, mapKey()) === Map.prototype.get.call(map, "named")),
		mapMemberValueAgain: attempt(() => map.get("named") === map.get("named")),
		mapBrandValueAgain: attempt(() => Map.prototype.get.call(map, "named") === Map.prototype.get.call(map, "named")),
		// A value read back is found by the value iteration hands out.
		mapMemberValueListed: attempt(() => [...map.values()].includes(map.get("named"))),
		mapBrandValueListed: attempt(() => [...Map.prototype.values.call(map)].includes(Map.prototype.get.call(map, "named"))),
		// forEach still calls back, and the key it hands over finds its entry.
		mapMemberForEach: attempt(() => {
			const found = [];
			map.forEach((entry, key) => found.push([typeof key, map.has(key), typeof entry]));
			return found;
		}),
		mapBrandForEach: attempt(() => {
			const found = [];
			Map.prototype.forEach.call(map, (entry, key) => found.push([typeof key, Map.prototype.has.call(map, key), typeof entry]));
			return found;
		}),
		setMemberHas: attempt(() => set.has(setKey())),
		setBrandHas: attempt(() => Set.prototype.has.call(set, setKey())),
		setMemberForEach: attempt(() => {
			const found = [];
			set.forEach((member) => found.push([typeof member, set.has(member)]));
			return found;
		}),
		setBrandForEach: attempt(() => {
			const found = [];
			Set.prototype.forEach.call(set, (member) => found.push([typeof member, Set.prototype.has.call(set, member)]));
			return found;
		}),
		weakMapMemberHas: attempt(() => weakMap.has(mapKey())),
		weakMapBrandHas: attempt(() => WeakMap.prototype.has.call(weakMap, mapKey())),
		weakMapMemberGet: attempt(() => typeof weakMap.get(mapKey())),
		weakMapBrandGet: attempt(() => typeof WeakMap.prototype.get.call(weakMap, mapKey())),
		weakMapMemberValueAgain: attempt(() => weakMap.get(mapKey()) === weakMap.get(mapKey())),
		weakMapBrandValueAgain: attempt(() => WeakMap.prototype.get.call(weakMap, mapKey()) === WeakMap.prototype.get.call(weakMap, mapKey())),
		weakSetMemberHas: attempt(() => weakSet.has(setKey())),
		weakSetBrandHas: attempt(() => WeakSet.prototype.has.call(weakSet, setKey()))
	};
}
