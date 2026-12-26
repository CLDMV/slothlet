/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: src/lib/patches/builtins/date.mjs
 *	@Date: 2026-11-30T21:11:40-08:00 (1796101900)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T23:23:52-08:00 (1797751432)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Date.prototype — every own brand method is wrapped; `toJSON` is generic (reads the receiver through its traps, so it already works on a fronted Date).
 */
import { checkFrameworkScript } from "#helpers/framework-hashes";

// This file's own load, checked like every file of slothlet's own: a loader transformed this file's source
// stands the pinned comparison down for the whole run (#1756).
checkFrameworkScript();
export default [
	{
		host: "Date.prototype",
		wrap: {
			toString: "read",
			toDateString: "read",
			toTimeString: "read",
			toISOString: "read",
			toUTCString: "read",
			toGMTString: "read",
			getDate: "read",
			setDate: "write",
			getDay: "read",
			getFullYear: "read",
			setFullYear: "write",
			getHours: "read",
			setHours: "write",
			getMilliseconds: "read",
			setMilliseconds: "write",
			getMinutes: "read",
			setMinutes: "write",
			getMonth: "read",
			setMonth: "write",
			getSeconds: "read",
			setSeconds: "write",
			getTime: "read",
			setTime: "write",
			getTimezoneOffset: "read",
			getUTCDate: "read",
			setUTCDate: "write",
			getUTCDay: "read",
			getUTCFullYear: "read",
			setUTCFullYear: "write",
			getUTCHours: "read",
			setUTCHours: "write",
			getUTCMilliseconds: "read",
			setUTCMilliseconds: "write",
			getUTCMinutes: "read",
			setUTCMinutes: "write",
			getUTCMonth: "read",
			setUTCMonth: "write",
			getUTCSeconds: "read",
			setUTCSeconds: "write",
			valueOf: "read",
			getYear: "read",
			setYear: "write",
			toLocaleString: "read",
			toLocaleDateString: "read",
			toLocaleTimeString: "read",
			toTemporalInstant: "read"
		},
		// Symbol.toPrimitive is OrdinaryToPrimitive: it reads valueOf/toString through the receiver
		generic: ["toJSON", "Symbol.toPrimitive"]
	}
];
