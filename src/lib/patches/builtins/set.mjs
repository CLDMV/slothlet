/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/set.mjs
 *	@Date: 2026-11-30T21:11:28-08:00 (1796101888)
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
 * Set.prototype — brand methods are wrapped; `size` is a wrapped getter; `[Symbol.toStringTag]` is data (non-function own property) and left generic.
 */
import { checkFrameworkScript } from "#helpers/framework-hashes";

// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
export default [
	{
		host: "Set.prototype",
		wrap: {
			has: "read",
			add: "write",
			delete: "write",
			clear: "write",
			entries: "read",
			forEach: "read",
			values: "read",
			keys: "read",
			"Symbol.iterator": "read",
			union: "read",
			intersection: "read",
			difference: "read",
			symmetricDifference: "read",
			isSubsetOf: "read",
			isSupersetOf: "read",
			isDisjointFrom: "read"
		},
		getters: { size: "read" },
		// The argument a member calls back: every other function argument is a member, stored as passed.
		callbacks: { forEach: 0 },
		generic: ["Symbol.toStringTag"]
	}
];
