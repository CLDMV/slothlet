/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1690_new_member_fronting_proxy/rows/d/rd.mjs
 *	@Date: 2026-12-19T21:24:47-08:00 (1797744287)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T00:15:48-08:00 (1797754548)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The reader of the module whose file `wn` is its root contributor (a default function), reading `self.wn` and naming what it found there.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Read `self.wn` and name what it holds.
 * @returns {*} The primitive read, `"W"` for the namespace holding `wops`, `"W2"` for the one holding `w2ops`, `"O"` for the
 *   object holding `a`, `"F"` for a function, `"undefined"` for nothing, or the error code the read was refused with.
 * @example
 * read(); // 5
 */
export function read() {
	try {
		const value = self.wn;
		if (value === undefined) return "undefined";
		if (typeof value !== "object" && typeof value !== "function") return value;
		if (typeof value.wops?.op === "function") return "W";
		if (typeof value.w2ops?.op === "function") return "W2";
		if (value.a !== undefined) return "O";
		if (typeof value === "function") return "F";
		return "other";
	} catch (error) {
		return error.code ?? error.constructor.name;
	}
}
