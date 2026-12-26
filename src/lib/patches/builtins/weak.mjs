/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/weak.mjs
 *	@Date: 2026-11-30T21:11:31-08:00 (1796101891)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T23:23:53-08:00 (1797751433)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * WeakMap / WeakSet / WeakRef prototypes — brand methods are wrapped; `[Symbol.toStringTag]` is data (non-function own property) and left generic on each.
 */
import { checkFrameworkScript } from "#helpers/framework-hashes";

// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
export default [
	{
		host: "WeakMap.prototype",
		wrap: {
			get: "read",
			set: "write",
			has: "read",
			delete: "write",
			getOrInsert: "write",
			getOrInsertComputed: "write"
		},
		// The argument a member calls back: every other function argument is a key or a value, stored as passed.
		callbacks: { getOrInsertComputed: 1 },
		generic: ["Symbol.toStringTag"]
	},
	{
		host: "WeakSet.prototype",
		wrap: { has: "read", add: "write", delete: "write" },
		generic: ["Symbol.toStringTag"]
	},
	{
		host: "WeakRef.prototype",
		wrap: { deref: "read" },
		generic: ["Symbol.toStringTag"]
	}
];
