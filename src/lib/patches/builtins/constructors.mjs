/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/constructors.mjs
 *	@Date: 2026-11-30T21:12:14-08:00 (1796101934)
 *	@Author: Shinrai
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:49:46-08:00 (1796104186)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** Constructor binding names to wrap (global binding and prototype.constructor, per B3.3); the registry builds the entries. */
export default [
	{ constructor: "Date" },
	{ constructor: "DataView" },
	{ constructor: "Int8Array" },
	{ constructor: "Uint8Array" },
	{ constructor: "Uint8ClampedArray" },
	{ constructor: "Int16Array" },
	{ constructor: "Uint16Array" },
	{ constructor: "Int32Array" },
	{ constructor: "Uint32Array" },
	{ constructor: "Float16Array" },
	{ constructor: "Float32Array" },
	{ constructor: "Float64Array" },
	{ constructor: "BigInt64Array" },
	{ constructor: "BigUint64Array" }
];
