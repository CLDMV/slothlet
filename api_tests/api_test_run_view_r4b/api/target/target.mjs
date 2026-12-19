/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_view_r4b/api/target/target.mjs
 *	@Date: 2026-12-10T02:00:00-08:00 (1796896800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T02:00:00-08:00 (1796896800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture for #1277: a target that reports who called it and the run it ran in.
 */

import { self, context } from "@cldmv/slothlet/runtime";

/**
 * Who called, who this is, and the run's context.
 * @returns {{caller: string|null, self: string, who: string|null}} The report.
 */
export function ping() {
	const meta = self.slothlet.metadata;
	return { caller: meta.caller()?.path?.join(".") ?? null, self: meta.self().path.join("."), who: context.who ?? null };
}

/** A getter that reports who read it. */
export const acc = {
	get who() {
		return ping();
	}
};

/**
 * A generator that reports who stepped it, at each step.
 * @returns {Generator<object>} The steps.
 */
export function* gen() {
	yield ping();
	yield ping();
}

/** A symbol-keyed method that reports who called it. */
export const prim = {
	[Symbol.toPrimitive]() {
		return JSON.stringify(ping());
	}
};
