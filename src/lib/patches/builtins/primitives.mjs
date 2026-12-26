/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/primitives.mjs
 *	@Date: 2026-11-30T21:12:08-08:00 (1796101928)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T23:23:52-08:00 (1797751432)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { checkFrameworkScript } from "#helpers/framework-hashes";

// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
export default [
	/** Boolean.prototype — toString and valueOf are brand and read-only. */
	{
		host: "Boolean.prototype",
		wrap: {
			toString: "read",
			valueOf: "read"
		},
		getters: {},
		generic: []
	},
	/** Number.prototype — every own method is brand and read-only. */
	{
		host: "Number.prototype",
		wrap: {
			toExponential: "read",
			toFixed: "read",
			toPrecision: "read",
			toString: "read",
			valueOf: "read",
			toLocaleString: "read"
		},
		getters: {},
		generic: []
	},
	/** String.prototype — toString/valueOf are brand; every other method reads the receiver through its traps and is left generic; length is a data member. */
	{
		host: "String.prototype",
		wrap: {
			toString: "read",
			valueOf: "read"
		},
		getters: {},
		// generic-throws(get:Symbol(Symbol.toPrimitive),get:toString) in the probe; "length" is data, not generic-throws
		generic: [
			"length",
			"anchor",
			"at",
			"big",
			"blink",
			"bold",
			"charAt",
			"charCodeAt",
			"codePointAt",
			"concat",
			"endsWith",
			"fontcolor",
			"fontsize",
			"fixed",
			"includes",
			"indexOf",
			"isWellFormed",
			"italics",
			"lastIndexOf",
			"link",
			"localeCompare",
			"match",
			"matchAll",
			"normalize",
			"padEnd",
			"padStart",
			"repeat",
			"replace",
			"replaceAll",
			"search",
			"slice",
			"small",
			"split",
			"strike",
			"sub",
			"substr",
			"substring",
			"sup",
			"startsWith",
			"toWellFormed",
			"trim",
			"trimStart",
			"trimLeft",
			"trimEnd",
			"trimRight",
			"toLocaleLowerCase",
			"toLocaleUpperCase",
			"toLowerCase",
			"toUpperCase",
			"Symbol.iterator"
		]
	},
	/** Symbol.prototype — brand methods read; description getter read; [Symbol.toStringTag] is data. */
	{
		host: "Symbol.prototype",
		wrap: {
			toString: "read",
			valueOf: "read",
			"Symbol.toPrimitive": "read"
		},
		getters: {
			description: "read"
		},
		// data member, left unwrapped
		generic: ["Symbol.toStringTag"]
	},
	/** BigInt.prototype — brand methods read; [Symbol.toStringTag] is data. */
	{
		host: "BigInt.prototype",
		wrap: {
			toLocaleString: "read",
			toString: "read",
			valueOf: "read"
		},
		getters: {},
		// data member, left unwrapped
		generic: ["Symbol.toStringTag"]
	}
];
