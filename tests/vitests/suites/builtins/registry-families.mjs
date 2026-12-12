/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/registry-families.mjs
 *	@Date: 2026-11-30T21:14:24-08:00 (1796102064)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:34:58-08:00 (1796103298)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A family table in the shape of `src/lib/patches/builtins/*.mjs` (see the top of
 * `src/lib/helpers/builtins-registry.mjs`), for the registry's own suites. It covers one host of each wrapper shape:
 * receiver methods and getters, aliases, arg0 statics, classifiers and constructors.
 * @module tests/vitests/suites/builtins/registry-families
 */

const map = [
	{
		host: "Map.prototype",
		wrap: {
			get: "read",
			set: "write",
			has: "read",
			delete: "write",
			clear: "write",
			entries: "read",
			forEach: "read",
			keys: "read",
			values: "read",
			getOrInsert: "write",
			getOrInsertComputed: "write",
			[Symbol.iterator]: "read"
		},
		getters: { size: "read" },
		generic: [Symbol.toStringTag]
	}
];

const set = [
	{
		host: "Set.prototype",
		wrap: { has: "read", add: "write", delete: "write", clear: "write", entries: "read", forEach: "read", values: "read", keys: "read" },
		getters: { size: "read" },
		generic: [Symbol.toStringTag]
	}
];

const date = [{ host: "Date.prototype", wrap: { getTime: "read", setTime: "write", valueOf: "read" }, generic: ["toJSON"] }];

const buffers = [
	{
		host: "ArrayBuffer.prototype",
		wrap: { slice: "read", resize: "write", transfer: "write", transferToFixedLength: "write" },
		getters: { byteLength: "read", maxByteLength: "read", resizable: "read", detached: "read" },
		generic: [Symbol.toStringTag]
	},
	{
		host: "%TypedArray%.prototype",
		wrap: { at: "read", fill: "write", slice: "read", subarray: "read" },
		getters: { buffer: "read", byteLength: "read", byteOffset: "read", length: "read", [Symbol.toStringTag]: "classifier" },
		generic: ["toString"]
	},
	{
		host: "DataView.prototype",
		wrap: { getUint8: "read", setUint8: "write" },
		getters: { buffer: "read", byteLength: "read", byteOffset: "read" },
		generic: [Symbol.toStringTag]
	}
];

const statics = [
	{ host: "ArrayBuffer", wrap: { isView: "classifier" } },
	{ host: "Error", wrap: { isError: "classifier" } },
	{ host: "Object.prototype", wrap: { toString: "classifier" } },
	{ host: "Atomics", wrap: { load: "arg0-read", store: "arg0-write", add: "arg0-write" } }
];

const constructors = [
	{ constructor: "Date" },
	{ constructor: "DataView" },
	"Uint8Array",
	{ name: "Int8Array" },
	{ binding: "Uint8ClampedArray" },
	{ global: "Int16Array" },
	{ constructor: "Uint16Array" },
	{ constructor: "Int32Array" },
	{ constructor: "Uint32Array" },
	{ constructor: "Float32Array" },
	{ constructor: "Float64Array" },
	{ constructor: "BigInt64Array" },
	{ constructor: "BigUint64Array" }
];

/**
 * The table, as `src/lib/patches/builtins/index.mjs` hands it: an array of the family files' default exports.
 * @type {Array<Array<object|string>>}
 */
export const FAMILIES = [map, set, date, buffers, statics, constructors];

/**
 * Only the Map family: one prototype unit, for state-machine rows that should touch as little as possible.
 * @type {Array<Array<object>>}
 */
export const MAP_ONLY = [map];
