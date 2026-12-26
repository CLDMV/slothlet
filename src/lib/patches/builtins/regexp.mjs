/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/regexp.mjs
 *	@Date: 2026-11-30T21:12:02-08:00 (1796101922)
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
	/**
	 * RegExp.prototype — `exec` recompiles or moves `lastIndex`, `compile` recompiles, and `test` with `Symbol.match`
	 * and `Symbol.replace` (which the language's `match`, `replace` and `replaceAll` read it by) move `lastIndex` as
	 * using a global or sticky one does: wrapped, and through a view held to the view's own rule of which members
	 * change the object (a global or sticky expression's are writes, one with neither flag's are reads — see the data
	 * view's `isDataReader`). `Symbol.split`, `Symbol.search` and `Symbol.matchAll` never change the expression — a
	 * `split` and a `matchAll` run on a fresh matcher, a `search` puts `lastIndex` back — so they are wrapped as
	 * reads, on the `Symbol`, brand and string forms alike. The flag getters read; `flags` reads through the receiver's
	 * getters and `toString` is the language's own for every object: both generic.
	 */
	{
		host: "RegExp.prototype",
		wrap: {
			exec: "write",
			compile: "write",
			test: "write",
			"Symbol.match": "write",
			"Symbol.matchAll": "read",
			"Symbol.replace": "write",
			"Symbol.search": "read",
			"Symbol.split": "read"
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
