/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_accessor_at_start/getters/gx.mjs
 *	@Date: 2026-12-27T21:40:13-08:00 (1798436413)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:47-08:00 (1798824827)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A getter and no setter on a named export, which the module writes itself.
 */
import { self } from "@cldmv/slothlet/runtime";
import { makeGetter } from "../lib/make.mjs";

/** The object. */
export const held = makeGetter("gx");

/**
 * The module's own write.
 * @returns {void}
 */
export function put() {
	self.gx.held.me = 5;
}
