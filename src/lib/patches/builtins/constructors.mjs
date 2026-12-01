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

import { Objects } from "#helpers/intrinsics";
/** Constructor binding names to wrap (global binding and prototype.constructor, per B3.3); the registry builds the entries. */
export default Objects.freeze([
	Objects.freeze({ constructor: "Date" }),
	Objects.freeze({ constructor: "DataView" }),
	Objects.freeze({ constructor: "Int8Array" }),
	Objects.freeze({ constructor: "Uint8Array" }),
	Objects.freeze({ constructor: "Uint8ClampedArray" }),
	Objects.freeze({ constructor: "Int16Array" }),
	Objects.freeze({ constructor: "Uint16Array" }),
	Objects.freeze({ constructor: "Int32Array" }),
	Objects.freeze({ constructor: "Uint32Array" }),
	Objects.freeze({ constructor: "Float16Array" }),
	Objects.freeze({ constructor: "Float32Array" }),
	Objects.freeze({ constructor: "Float64Array" }),
	Objects.freeze({ constructor: "BigInt64Array" }),
	Objects.freeze({ constructor: "BigUint64Array" })
]);
