/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/data-view.mjs
 *	@Date: 2026-11-30T21:12:20-08:00 (1796101940)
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
export default Objects.freeze([
	/** DataView.prototype — every get and set accessor wrapped (get read, set write); getters read; tag is data. */
	Objects.freeze({
		host: "DataView.prototype",
		wrap: Objects.freeze({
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
		}),
		getters: Objects.freeze({
			buffer: "read",
			byteLength: "read",
			byteOffset: "read"
		}),
		// data member, left unwrapped
		generic: Objects.freeze(["[Symbol.toStringTag]"])
	})
]);
