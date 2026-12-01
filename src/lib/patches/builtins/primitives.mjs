/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/primitives.mjs
 *	@Date: 2026-11-30T21:12:08-08:00 (1796101928)
 *	@Author: Shinrai
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:49:46-08:00 (1796104186)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { Objects } from "#helpers/intrinsics";
export default Objects.freeze([
	/** Boolean.prototype — toString and valueOf are brand and read-only. */
	Objects.freeze({
		host: "Boolean.prototype",
		wrap: Objects.freeze({
			toString: "read",
			valueOf: "read"
		}),
		getters: Objects.freeze({}),
		generic: Objects.freeze([])
	}),
	/** Number.prototype — every own method is brand and read-only. */
	Objects.freeze({
		host: "Number.prototype",
		wrap: Objects.freeze({
			toExponential: "read",
			toFixed: "read",
			toPrecision: "read",
			toString: "read",
			valueOf: "read",
			toLocaleString: "read"
		}),
		getters: Objects.freeze({}),
		generic: Objects.freeze([])
	}),
	/** String.prototype — toString/valueOf are brand; every other method reads the receiver through its traps and is left generic; length is a data member. */
	Objects.freeze({
		host: "String.prototype",
		wrap: Objects.freeze({
			toString: "read",
			valueOf: "read"
		}),
		getters: Objects.freeze({}),
		// generic-throws(get:Symbol(Symbol.toPrimitive),get:toString) in the probe; "length" is data, not generic-throws
		generic: Objects.freeze([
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
			"[Symbol.iterator]"
		])
	}),
	/** Symbol.prototype — brand methods read; description getter read; [Symbol.toStringTag] is data. */
	Objects.freeze({
		host: "Symbol.prototype",
		wrap: Objects.freeze({
			toString: "read",
			valueOf: "read",
			"[Symbol.toPrimitive]": "read"
		}),
		getters: Objects.freeze({
			description: "read"
		}),
		// data member, left unwrapped
		generic: Objects.freeze(["[Symbol.toStringTag]"])
	}),
	/** BigInt.prototype — brand methods read; [Symbol.toStringTag] is data. */
	Objects.freeze({
		host: "BigInt.prototype",
		wrap: Objects.freeze({
			toLocaleString: "read",
			toString: "read",
			valueOf: "read"
		}),
		getters: Objects.freeze({}),
		// data member, left unwrapped
		generic: Objects.freeze(["[Symbol.toStringTag]"])
	})
]);
