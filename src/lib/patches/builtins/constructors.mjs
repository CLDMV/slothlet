/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/constructors.mjs
 *	@Date: 2026-11-30T21:12:14-08:00 (1796101934)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T23:23:52-08:00 (1797751432)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/** Constructor binding names to wrap (global binding and prototype.constructor, per B3.3); the registry builds the entries. */
import { checkFrameworkScript } from "#helpers/framework-hashes";

// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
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
