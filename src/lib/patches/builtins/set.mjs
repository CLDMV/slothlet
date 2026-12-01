/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/set.mjs
 *	@Date: 2026-11-30T21:11:28-08:00 (1796101888)
 *	@Author: Shinrai
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:49:47-08:00 (1796104187)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { Objects } from "#helpers/intrinsics";

/**
 * Set.prototype — brand methods are wrapped; `size` is a wrapped getter; `[Symbol.toStringTag]` is data (non-function own property) and left generic.
 */
export default Objects.freeze([
	Objects.freeze({
		host: "Set.prototype",
		wrap: Objects.freeze({
			has: "read",
			add: "write",
			delete: "write",
			clear: "write",
			entries: "read",
			forEach: "read",
			values: "read",
			keys: "read",
			"[Symbol.iterator]": "read",
			union: "read",
			intersection: "read",
			difference: "read",
			symmetricDifference: "read",
			isSubsetOf: "read",
			isSupersetOf: "read",
			isDisjointFrom: "read"
		}),
		getters: Objects.freeze({ size: "read" }),
		generic: Objects.freeze(["[Symbol.toStringTag]"])
	})
]);
