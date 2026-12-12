/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_result_rules/guest/probe.mjs
 *	@Date: 2026-12-12T00:00:00-08:00 (1797062400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T00:00:00-08:00 (1797062400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that reads, calls, writes and describes other modules' members by path — including members
 * of what a getter returned — reporting each outcome.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a step and report its outcome.
 * @param {function(): *} step - The step.
 * @returns {*} The step's result, or the code of the error it was refused with.
 * @example
 * attempt(() => "done"); // "done"
 */
function attempt(step) {
	try {
		return step();
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * The node `self` holds at a dotted path.
 * @param {string[]} parts - The path's segments.
 * @returns {*} What is there.
 * @example
 * at(["store"]);
 */
function at(parts) {
	let node = self;
	for (const part of parts) node = node[part];
	return node;
}

/**
 * Read a member.
 * @param {string} path - Its dotted api path.
 * @returns {*} Its value, or the refusal's code.
 * @example
 * read("store.data"); // 7
 */
export function read(path) {
	return attempt(() => at(path.split(".")));
}

/**
 * Call a function member.
 * @param {string} path - Its dotted api path.
 * @returns {*} What it returned, or the refusal's code.
 * @example
 * call("store.obj.fn"); // "called"
 */
export function call(path) {
	return attempt(() => at(path.split("."))());
}

/**
 * Assign a member.
 * @param {string} path - Its dotted api path.
 * @param {*} value - The value assigned.
 * @returns {string} `"done"`, or the refusal's code.
 * @example
 * write("store.obj.s", 5); // "done"
 */
export function write(path, value) {
	return attempt(() => {
		const parts = path.split(".");
		at(parts.slice(0, -1))[parts[parts.length - 1]] = value;
		return "done";
	});
}

/**
 * A member's own descriptor.
 * @param {string} path - Its dotted api path.
 * @returns {*} The descriptor, or the refusal's code.
 * @example
 * describe("store.obj.s"); // { value: "value", ... }
 */
export function describe(path) {
	return attempt(() => {
		const parts = path.split(".");
		return Object.getOwnPropertyDescriptor(at(parts.slice(0, -1)), parts[parts.length - 1]);
	});
}

/**
 * The spread of a member.
 * @param {string} path - Its dotted api path.
 * @returns {*} The spread copy, or the refusal's code.
 * @example
 * spread("store.obj"); // { s: "value", ... }
 */
export function spread(path) {
	return attempt(() => ({ ...at(path.split(".")) }));
}

/**
 * A member's enumerable own values, via Object.values.
 * @param {string} path - Its dotted api path.
 * @returns {*} The values, or the refusal's code.
 * @example
 * values("store.obj"); // ["value", ...]
 */
export function values(path) {
	return attempt(() => Object.values(at(path.split("."))));
}

/**
 * A member as JSON, via JSON.stringify.
 * @param {string} path - Its dotted api path.
 * @returns {*} The JSON text, or the refusal's code.
 * @example
 * json("store.obj"); // '{"s":"value"}'
 */
export function json(path) {
	return attempt(() => JSON.stringify(at(path.split("."))));
}

/**
 * A member's keys, sorted.
 * @param {string} path - Its dotted api path.
 * @returns {string[]|string} The keys, or the refusal's code.
 * @example
 * keys("store.obj"); // ["fn", "s"]
 */
export function keys(path) {
	return attempt(() => Object.keys(at(path.split("."))).sort());
}

/** What a call handed back, kept for later reads. */
let kept = null;

/**
 * Call a member and keep what it returned.
 * @param {string} path - The member's dotted api path.
 * @returns {string} `"kept"`, or the refusal's code.
 * @example
 * keepFromCall("peer.hand"); // "kept"
 */
export function keepFromCall(path) {
	return attempt(() => {
		kept = at(path.split("."))();
		return "kept";
	});
}

/**
 * Read a member of what keepFromCall kept.
 * @param {string} key - The member's key.
 * @returns {*} Its value, or the refusal's code.
 * @example
 * readKept("s"); // "value"
 */
export function readKept(key) {
	return attempt(() => kept[key]);
}
