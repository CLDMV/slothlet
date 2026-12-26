/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/data-view.mjs
 *	@Date: 2026-11-30T21:12:20-08:00 (1796101940)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T23:23:52-08:00 (1797751432)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { checkFrameworkScript } from "#helpers/framework-hashes";

// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
export default [
	/** DataView.prototype — every get and set accessor wrapped (get read, set write); getters read; tag is data. */
	{
		host: "DataView.prototype",
		wrap: {
			getInt8: "read",
			setInt8: "write",
			getUint8: "read",
			setUint8: "write",
			getInt16: "read",
			setInt16: "write",
			getUint16: "read",
			setUint16: "write",
			getInt32: "read",
			setInt32: "write",
			getUint32: "read",
			setUint32: "write",
			getFloat16: "read",
			setFloat16: "write",
			getFloat32: "read",
			setFloat32: "write",
			getFloat64: "read",
			setFloat64: "write",
			getBigInt64: "read",
			setBigInt64: "write",
			getBigUint64: "read",
			setBigUint64: "write"
		},
		getters: {
			buffer: "read",
			byteLength: "read",
			byteOffset: "read"
		},
		// data member, left unwrapped
		generic: ["Symbol.toStringTag"]
	}
];
