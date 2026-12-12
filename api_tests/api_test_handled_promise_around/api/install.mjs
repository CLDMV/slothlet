/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_handled_promise_around/api/install.mjs
 *	@Date: 2026-11-30T23:02:56-08:00 (1796108576)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T23:25:38-08:00 (1796109938)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Registers the around hooks on the `module.*` leaves through `self`, so they run as this file's hooks: handed their
 * payload as this module reads the api.
 * @module api_test_handled_promise_around/install
 */
import { self } from "@cldmv/slothlet/runtime";
import { register } from "../lib/forms.mjs";

/** @returns {string} Done. */
export function hooks() {
	register((pattern, handler) => self.slothlet.hook.on(pattern, handler), "module");
	return "registered";
}
