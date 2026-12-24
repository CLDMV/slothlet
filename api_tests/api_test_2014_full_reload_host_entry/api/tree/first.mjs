/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2014_full_reload_host_entry/api/tree/first.mjs
 *	@Date: 2026-12-21T23:07:19-08:00 (1797923239)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T23:20:28-08:00 (1797924028)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The node the host and the module write onto, and the module write the module-write rows make
 * (#2014): `hns` is not a member of the module, so a write of it at runtime is a created member.
 * @module api_tests/api_test_2014_full_reload_host_entry/api/tree/first
 */
import { self } from "@cldmv/slothlet/runtime";

/** The node's own marker, so the reload's rebuild reads the module. */
export const kind = "first";

/**
 * The module write the module-write rows make: the same member the host write rows make, written by the module.
 * @param {*} v - The value to write.
 * @returns {void}
 */
export function writeHns(v) {
	self.tree.first.hns = v;
}
