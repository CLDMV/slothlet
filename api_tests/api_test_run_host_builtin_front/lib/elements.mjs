/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_host_builtin_front/lib/elements.mjs
 *	@Date: 2026-12-01T11:21:39-08:00 (1796152899)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T11:25:30-08:00 (1796153130)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Plain tables for the run suite on the host's front over a run's copy of a built-in: element writes (a
 * typed array's index, a definition of one, a pattern's `lastIndex`) beside the method and brand writes of
 * `api_test_run_host_builtin_writes`, each read back two ways. The same functions run on plain values (the twin) and on
 * what slothlet hands out.
 * @module api_tests/api_test_run_host_builtin_front/lib/elements
 */

import { DATA_WRITES, DEFAULT_WRITES, outcome, readData, writeData } from "../../api_test_run_host_builtin_writes/lib/rows.mjs";

const TypedArray = Object.getPrototypeOf(Uint8Array);

/**
 * Writes of an element the object holds, made with `=` or `Object.defineProperty`, each with what it answers.
 * @type {Record<string, {target: string, element: function(object): *, read: function(object): *, brandRead: function(object): *}>}
 */
export const ELEMENT_WRITES = {
	bytesIndex: {
		target: "bytes",
		element: (b) => {
			b[0] = 5;
			return b[0];
		},
		read: (b) => [...b],
		brandRead: (b) => [...TypedArray.prototype.values.call(b)]
	},
	bytesDefine: {
		target: "bytes",
		element: (b) => Object.defineProperty(b, "2", { value: 9, writable: true, enumerable: true, configurable: true }) === b,
		read: (b) => [...b],
		brandRead: (b) => [...TypedArray.prototype.values.call(b)]
	},
	patternLastIndex: {
		target: "pattern",
		element: (r) => {
			r.lastIndex = 3;
			return r.lastIndex;
		},
		read: (r) => [r.lastIndex, r.source],
		brandRead: (r) => [r.lastIndex, Object.getOwnPropertyDescriptor(RegExp.prototype, "source").get.call(r)]
	}
};

/**
 * Whether a write is one of {@link ELEMENT_WRITES}.
 * @param {string} name - A write's name.
 * @returns {boolean} True for an element write.
 */
export const isElement = (name) => Object.hasOwn(ELEMENT_WRITES, name);

/**
 * Make a write on `data` (the `data` file's values, or the api root for the `tags` default export) and read it back.
 * @param {object} data - The values.
 * @param {string} name - A `DATA_WRITES`, `DEFAULT_WRITES` or {@link ELEMENT_WRITES} key.
 * @param {"member"|"brand"|"element"} how - How the write is made.
 * @returns {object} What it answered and read back.
 */
export function writeAny(data, name, how) {
	if (!isElement(name)) return writeData(data, name, how);
	const row = ELEMENT_WRITES[name];
	const result = outcome(() => row.element(data[row.target]));
	return readAny(data, name, result);
}

/**
 * Read a write's target back both ways.
 * @param {object} data - The values.
 * @param {string} name - A write's name.
 * @param {object} [result] - What the write answered.
 * @returns {object} The reads.
 */
export function readAny(data, name, result) {
	if (!isElement(name)) return readData(data, name, result);
	const row = ELEMENT_WRITES[name];
	return { result, read: outcome(() => row.read(data[row.target])), brandRead: outcome(() => row.brandRead(data[row.target])) };
}

/** Every write's name, with the ways it is made. @type {Array<[string, string]>} */
export const ALL_WRITES = [
	...Object.keys(DATA_WRITES).flatMap((name) => [
		[name, "member"],
		[name, "brand"]
	]),
	...Object.keys(DEFAULT_WRITES).flatMap((name) => [
		[name, "member"],
		[name, "brand"]
	]),
	...Object.keys(ELEMENT_WRITES).map((name) => [name, "element"])
];
