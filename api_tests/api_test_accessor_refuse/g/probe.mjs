/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_accessor_refuse/g/probe.mjs
 *	@Date: 2026-12-21T13:51:42-08:00 (1797889902)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T11:42:06-08:00 (1797968526)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The reading module's steps on the owning module's nodes, through `self`.
 */
import { self } from "@cldmv/slothlet/runtime";
import { keyOf, handedOut } from "../lib/steps.mjs";

/**
 * Take the member's description and call both halves, as a module the rules deny would.
 * @param {string} nodeName - The node of `self.m`.
 * @param {string} key - The member.
 * @returns {object} What was got and what each half answered.
 */
export function handed(nodeName, key) {
	return handedOut(self.m[nodeName], keyOf(key));
}
