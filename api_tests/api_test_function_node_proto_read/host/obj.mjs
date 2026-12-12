/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_function_node_proto_read/host/obj.mjs
 *	@Date: 2026-11-28T22:08:17-08:00 (1795932497)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T22:14:14-08:00 (1795932854)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object node (`box`) and a function node holding a child (`named`).
 * @module api_test_function_node_proto_read/host/obj
 */

/** A plain object export. */
export const box = { marker: 1 };

/**
 * A function export with a child of its own.
 * @returns {string} Its name.
 */
export function named() {
	return "named";
}
named.child = { c: 3 };
