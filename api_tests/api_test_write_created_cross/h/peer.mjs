/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_write_created_cross/h/peer.mjs
 *	@Date: 2026-12-27T22:40:25-08:00 (1798440025)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:41:41-08:00 (1798825301)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The holding module's own writer of its members.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Set a member.
 * @param {string} at - The holder's api path.
 * @param {string} key - The member.
 * @param {*} value - The value.
 * @returns {string} `"done"`, or the error code the write was refused with.
 * @example
 * put("h.kinds.leaf", "made", 1); // "done"
 */
export function put(at, key, value) {
	try {
		at.split(".").reduce((node, part) => node[part], self)[key] = value;
		return "done";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}
