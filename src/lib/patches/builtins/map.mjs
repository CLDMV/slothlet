/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/map.mjs
 *	@Date: 2026-11-30T21:11:24-08:00 (1796101884)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:42:36-08:00 (1798825356)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Map.prototype — brand methods are wrapped; `size` is a wrapped getter; `[Symbol.toStringTag]` is data (non-function own property) and left generic.
 */
import { checkFrameworkScript } from "#helpers/framework-hashes";

// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
export default [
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
			"Symbol.iterator": "read"
		},
		getters: { size: "read" },
		// The argument a member calls back: every other function argument is a key or a value, stored as passed.
		callbacks: { forEach: 0, getOrInsertComputed: 1 },
		generic: ["Symbol.toStringTag"]
	}
];
