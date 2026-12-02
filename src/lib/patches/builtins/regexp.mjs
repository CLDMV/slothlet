/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/regexp.mjs
 *	@Date: 2026-11-30T21:12:02-08:00 (1796101922)
 *	@Author: Shinrai
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T00:11:43-08:00 (1796199103)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

export default [
	/**
	 * RegExp.prototype — `exec` recompiles or moves `lastIndex`, `compile` recompiles, and `test` with the `Symbol`
	 * methods the language's string methods hand to a regular expression move `lastIndex` as using a global or sticky
	 * one does: all wrapped, and through a view held to the view's own rule of which members change the object (a
	 * global or sticky expression's are writes, one with neither flag's are reads — see the data view's
	 * `isDataReader`). The flag getters read; `flags` reads through the receiver's getters and `toString` is the
	 * language's own for every object: both generic.
	 */
	{
		host: "RegExp.prototype",
		wrap: {
			exec: "write",
			compile: "write",
			test: "write",
			"Symbol.match": "write",
			"Symbol.matchAll": "write",
			"Symbol.replace": "write",
			"Symbol.search": "write",
			"Symbol.split": "write"
		},
		getters: {
			source: "read",
			global: "read",
			ignoreCase: "read",
			multiline: "read",
			dotAll: "read",
			hasIndices: "read",
			sticky: "read",
			unicode: "read",
			unicodeSets: "read"
		},
		generic: ["flags", "toString"]
	}
];
