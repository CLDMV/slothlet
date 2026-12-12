/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_brand_crossed_buffers/api/maker.mjs
 *	@Date: 2026-12-01T08:13:51-08:00 (1796141631)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T08:26:50-08:00 (1796142410)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that constructs the `kinds` classes through `self` and runs the fixture's steps on the
 * instances.
 * @module api_test_brand_crossed_buffers.maker
 */
import { self } from "@cldmv/slothlet/runtime";
import { runClassSteps } from "../lib/steps.mjs";

/**
 * Run every step on the classes read through `self`.
 * @returns {Promise<object>} The outcomes (see `runClassSteps`).
 */
export async function instances() {
	await self.kinds.ready();
	return runClassSteps(self.kinds);
}
