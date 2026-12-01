/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/regexp.mjs
 *	@Date: 2026-11-30T21:12:02-08:00 (1796101922)
 *	@Author: Shinrai
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:49:46-08:00 (1796104186)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

export default [
	/** RegExp.prototype — exec and compile mutate the receiver (lastIndex / recompile) so both are write; flag getters read; the rest generic. */
	{
		host: "RegExp.prototype",
		wrap: {
			exec: "write",
			compile: "write"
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
		// generic-throws in the probe (they read flags/source/lastIndex/constructor through the receiver's traps)
		generic: ["flags", "test", "toString", "[Symbol.match]", "[Symbol.matchAll]", "[Symbol.replace]", "[Symbol.search]", "[Symbol.split]"]
	}
];
