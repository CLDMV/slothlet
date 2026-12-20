/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_module_proxy_allowed_values/lib/probe.mjs
 *	@Date: 2026-12-19T20:19:13-08:00 (1797740353)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T22:44:51-08:00 (1797749091)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The reads the rows make of a node, the same for the node a module reads and for its plain-JS twin.
 * @module api_test_module_proxy_allowed_values.lib.probe
 */
import { inspect } from "node:util";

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
 * How many reads of `v` a route makes through the `get` trap, and how it ends: the count alone where it returns, the count
 * and the error's name where it throws.
 * @param {function(): number} count - The count of the node's `v` reads.
 * @param {function(): *} route - The route.
 * @returns {number|Array<number|string>} The count, or the count and the error's name.
 */
function counted(count, route) {
	const before = count();
	try {
		route();
	} catch (error) {
		return [count() - before, `error:${typeof error.code === "string" ? error.code : error.name}`];
	}
	return count() - before;
}

/**
 * The reads, by name. Each takes the node and the count of its `v` reads, and answers plain data. The `v reads by` ones
 * answer how many times a route reads `v` through the `get` trap.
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
	"v reads by JSON": (p, count) => counted(count, () => JSON.stringify(p)),
	"v reads by spread": (p, count) => counted(count, () => ({ ...p })),
	"v reads by entries": (p, count) => counted(count, () => Object.entries(p)),
	"v reads by Object.assign": (p, count) => counted(count, () => Object.assign({}, p)),
	"v reads by keys and reads": (p, count) =>
		counted(count, () => {
			for (const key of Object.keys(p)) void p[key];
		}),
	"v reads by for-in": (p, count) =>
		counted(count, () => {
			for (const key in p) void p[key];
		}),
	"v reads by structuredClone": (p, count) => counted(count, () => structuredClone(p)),
	structuredClone: (p) => {
		try {
			return plain(structuredClone(p));
		} catch (error) {
			return `error:${typeof error.code === "string" ? error.code : error.name}`;
		}
	},
	"v reads by inspect": (p, count) => counted(count, () => inspect(p))
};
