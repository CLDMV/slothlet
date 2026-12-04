/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_host_front_values/lib/values.mjs
 *	@Date: 2026-12-01T15:03:49-08:00 (1796166229)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T03:54:01-08:00 (1796212441)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The values the `data` file exports, made fresh, and what the suite reads of them, so a test can make
 * the same steps on plain values and compare.
 * @module api_tests/api_test_run_host_front_values/lib/values
 */

import util from "node:util";

/**
 * Fresh values: a `Map`, a `Set`, a `Map` holding a `Map`, a `Map` holding a plain object and an array, an array at
 * the path itself, and a `Uint8Array`.
 * @returns {{map: Map, set: Set, outer: Map, holder: Map, list: Array<number>, bytes: Uint8Array}} The values.
 */
export function makeValues() {
	return {
		map: new Map([["a", 1]]),
		set: new Set(["s"]),
		outer: new Map([["inner", new Map([["q", 1]])]]),
		holder: new Map([
			["o", { x: 1 }],
			["arr", [1, 2]]
		]),
		list: [1, 2, 3],
		bytes: new Uint8Array([1, 2, 3, 4])
	};
}

/**
 * Whether a value is a Proxy.
 * @param {*} value - The value.
 * @returns {boolean} True for one.
 */
const isProxy = (value) => value !== null && (typeof value === "object" || typeof value === "function") && util.types.isProxy(value);

/**
 * A label for a member of a `Map` or `Set`: the name of the holder's value it is, else the value for a primitive,
 * else `"<object>"`.
 * @param {object} holder - What holds the values (the `data` node, or plain values).
 * @param {*} value - The member.
 * @returns {*} The label.
 */
function label(holder, value) {
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
	for (const name of ["map", "set", "outer", "holder", "list", "bytes", "other"]) if (holder[name] === value) return `<${name}>`;
	if (value === holder.outer.get("inner")) return "<inner>";
	if (value === holder.holder.get("o")) return "<o>";
	return isProxy(value) ? "<proxy>" : "<object>";
}

/**
 * What the suite reads of the values: each one's content, with its members labelled, whether any is a Proxy, and
 * which of them are the same object.
 * @param {object} holder - What holds the values.
 * @returns {object} The reads.
 */
export function readValues(holder) {
	const keys = (value) => (value instanceof Map ? [...value.keys()] : value instanceof Set ? [...value] : null);
	const labelled = (value) => keys(value)?.map((member) => label(holder, member)) ?? null;
	const map = holder.map;
	const values = [...map.values()];
	const plain = values.find((value) => value !== null && typeof value === "object" && !(value instanceof Map) && !(value instanceof Set));
	return {
		map: labelled(map),
		mapValues: values.map((value) => label(holder, value)),
		mapProp: Object.hasOwn(map, "prop") ? label(holder, map.prop) : null,
		set: labelled(holder.set),
		outer: labelled(holder.outer),
		outerValues: [...holder.outer.values()].map((value) => label(holder, value)),
		inner: labelled(holder.outer.get("inner")),
		innerOfV: labelled(holder.outer.get("v")),
		other: "other" in holder ? label(holder, holder.other) : null,
		otherContent: "other" in holder ? labelled(holder.other) : null,
		plain: plain === undefined ? null : { ...plain },
		bytes: [...holder.bytes],
		proxies: [map, holder.set, holder.outer, holder.outer.get("inner"), ...values, ...[...map.keys()]].some(isProxy)
	};
}
