/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/set.mjs
 *	@Date: 2026-11-30T21:11:28-08:00 (1796101888)
 *	@Author: Shinrai
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T08:31:15-08:00 (1796142675)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Set.prototype — brand methods are wrapped; `size` is a wrapped getter; `[Symbol.toStringTag]` is data (non-function own property) and left generic.
 */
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
