/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/weak.mjs
 *	@Date: 2026-11-30T21:11:31-08:00 (1796101891)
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
 * WeakMap / WeakSet / WeakRef prototypes — brand methods are wrapped; `[Symbol.toStringTag]` is data (non-function own property) and left generic on each.
 */
export default Objects.freeze([
	Objects.freeze({
		host: "WeakMap.prototype",
		wrap: Objects.freeze({
			get: "read",
			set: "write",
			has: "read",
			delete: "write",
			getOrInsert: "read",
			getOrInsertComputed: "read"
		}),
		generic: Objects.freeze(["[Symbol.toStringTag]"])
	}),
	Objects.freeze({
		host: "WeakSet.prototype",
		wrap: Objects.freeze({ has: "read", add: "write", delete: "write" }),
		generic: Objects.freeze(["[Symbol.toStringTag]"])
	}),
	Objects.freeze({
		host: "WeakRef.prototype",
		wrap: Objects.freeze({ deref: "read" }),
		generic: Objects.freeze(["[Symbol.toStringTag]"])
	})
]);
