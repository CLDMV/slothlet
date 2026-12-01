/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/array-buffer.mjs
 *	@Date: 2026-11-30T21:11:43-08:00 (1796101903)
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
 * ArrayBuffer.prototype — brand methods are wrapped; length/state getters are wrapped; `[Symbol.toStringTag]` is data (non-function own property) and left generic.
 */
export default Objects.freeze([
	Objects.freeze({
		host: "ArrayBuffer.prototype",
		wrap: Objects.freeze({
			slice: "read",
			resize: "write",
			transfer: "write",
			transferToFixedLength: "write"
		}),
		getters: Objects.freeze({
			byteLength: "read",
			maxByteLength: "read",
			resizable: "read",
			detached: "read"
		}),
		generic: Objects.freeze(["[Symbol.toStringTag]"])
	})
]);
