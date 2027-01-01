/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/shared-array-buffer.mjs
 *	@Date: 2026-11-30T21:11:45-08:00 (1796101905)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:42:37-08:00 (1798825357)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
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
