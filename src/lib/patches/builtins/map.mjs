/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/map.mjs
 *	@Date: 2026-11-30T21:11:24-08:00 (1796101884)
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

/**
 * Map.prototype — brand methods are wrapped; `size` is a wrapped getter; `[Symbol.toStringTag]` is data (non-function own property) and left generic.
 */
export default Objects.freeze([
	Objects.freeze({
		host: "Map.prototype",
		wrap: Objects.freeze({
			get: "read",
			set: "write",
			has: "read",
			delete: "write",
			clear: "write",
			entries: "read",
			forEach: "read",
			keys: "read",
			values: "read",
			getOrInsert: "read",
			getOrInsertComputed: "read",
			"[Symbol.iterator]": "read"
		}),
		getters: Objects.freeze({ size: "read" }),
		generic: Objects.freeze(["[Symbol.toStringTag]"])
	})
]);
