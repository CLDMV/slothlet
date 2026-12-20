/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_allowed_values/lib/probe.mjs
 *	@Date: 2026-12-19T20:19:13-08:00 (1797740353)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T20:28:52-08:00 (1797740932)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The reads the rows make of a node, the same for the node a module reads and for its plain-JS twin.
 * @module api_test_module_proxy_allowed_values.lib.probe
 */

/**
 * A member's value as plain data: a primitive as is, an object as its JSON, a function as what its call answers.
 * @param {*} value - The member's value.
 * @returns {*} The value as plain data.
 */
function plain(value) {
	if (typeof value === "function") return `call:${value()}`;
	if (value !== null && typeof value === "object") return `json:${JSON.stringify(value)}`;
	return value;
}

/**
 * The reads, by name. Each takes the node and the count of its `v` reads, and answers plain data. The last three answer
 * whether a spread copy, `JSON.stringify` and `Object.entries` read `v` through the `get` trap.
 * @type {Object<string, function(object, function(): number): *>}
 */
export const READS = {
	v: (p) => p.v,
	deep: (p) => p.o.deep.x,
	call: (p) => p.f(),
	"spread call": (p) => ({ ...p }).f(),
	json: (p) => JSON.stringify(p),
	spread: (p) => Object.entries({ ...p }).map(([key, value]) => [key, plain(value)]),
	entries: (p) => Object.entries(p).map(([key, value]) => [key, plain(value)]),
	keys: (p) => Object.keys(p),
	"spread keys": (p) => Object.keys({ ...p }),
	descriptor: (p) => Object.getOwnPropertyDescriptor(p, "v").value,
	"o identity": (p) => p.o === p.o,
	"f identity": (p) => p.f === p.f,
	"v read by spread": (p, count) => {
		const before = count();
		void { ...p };
		return count() > before;
	},
	"v read by JSON": (p, count) => {
		const before = count();
		JSON.stringify(p);
		return count() > before;
	},
	"v read by entries": (p, count) => {
		const before = count();
		Object.entries(p);
		return count() > before;
	}
};
