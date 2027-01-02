/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2266_inspect_backlink/api/guest/guest.mjs
 *	@Date: 2026-12-30T15:47:52-08:00 (1798674472)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:34:12-08:00 (1798824852)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The denied module: it inspects and reads the node the host handed the api at `v.r`.
 */
import { self } from "@cldmv/slothlet/runtime";
import { inspect } from "node:util";

/**
 * What `util.inspect` prints for the node, at the depth given.
 * @param {number} [depth=3] - The inspect depth.
 * @returns {string} The print.
 */
export function print(depth = 3) {
	return inspect(self.v.r, { depth });
}

/**
 * What the direct read of the denied member answers.
 * @returns {string} The value, or the error's name.
 */
export function readSecret() {
	try {
		return self.v.r.secret.s;
	} catch (error) {
		return error.constructor.name;
	}
}

/**
 * What `JSON.stringify` makes of the node.
 * @returns {string} The JSON, or the error's name.
 */
export function stringify() {
	try {
		return JSON.stringify(self.v.r);
	} catch (error) {
		return error.constructor.name;
	}
}

/**
 * What a read through the back-link answers: the module reaches `r.kid.up.secret.s`.
 * @returns {string} The value, or the error's name.
 */
export function readThroughBacklink() {
	try {
		return self.v.r.kid.up.secret.s;
	} catch (error) {
		return error.constructor.name;
	}
}
