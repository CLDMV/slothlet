/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/shared-array-buffer.mjs
 *	@Date: 2026-11-30T21:11:45-08:00 (1796101905)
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
 * SharedArrayBuffer.prototype — brand methods are wrapped; length/state getters are wrapped; `[Symbol.toStringTag]` is data (non-function own property) and left generic.
 */
import { checkFrameworkScript } from "#helpers/framework-hashes";

// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
export default [
	{
		host: "SharedArrayBuffer.prototype",
		wrap: { slice: "read", grow: "write" },
		getters: {
			byteLength: "read",
			maxByteLength: "read",
			growable: "read"
		},
		generic: ["Symbol.toStringTag"]
	}
];
