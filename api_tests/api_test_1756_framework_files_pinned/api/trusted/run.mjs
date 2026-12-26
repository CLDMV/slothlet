/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1756_framework_files_pinned/api/trusted/run.mjs
 *	@Date: 2026-12-21T21:19:19-08:00 (1797916759)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T21:58:44-08:00 (1797919124)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * @fileoverview The leaf that runs code the host compiled and hands it its own view: `run` calls the function it was
 * given with this module's `self`, so the code the host compiled runs with this leaf's call on the stack above it and
 * the walk reads whose code it is when it reads this module's own private member (#1756).
 *
 * @module api_test_1756_framework_files_pinned.api.trusted.run
 */

/**
 * Call the function the caller handed over with this module's own view, as this leaf's own call.
 * @param {function(object): *} fn - The function to call.
 * @returns {*} What the function answered.
 * @public
 *
 * @example
 * api.trusted.run((view) => view.trusted.internals.__secret()); // "s3cret"
 */
export function run(fn) {
	return fn(self);
}
