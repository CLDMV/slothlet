/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/shared-array-buffer.mjs
 *	@Date: 2026-11-30T21:11:45-08:00 (1796101905)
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
 * SharedArrayBuffer.prototype — brand methods are wrapped; length/state getters are wrapped; `[Symbol.toStringTag]` is data (non-function own property) and left generic.
 */
export default Objects.freeze([
	Objects.freeze({
		host: "SharedArrayBuffer.prototype",
		wrap: Objects.freeze({ slice: "read", grow: "write" }),
		getters: Objects.freeze({
			byteLength: "read",
			maxByteLength: "read",
			growable: "read"
		}),
		generic: Objects.freeze(["[Symbol.toStringTag]"])
	})
]);
