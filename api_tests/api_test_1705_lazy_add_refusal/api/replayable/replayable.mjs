/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_lazy_add_refusal/api/replayable/replayable.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T17:44:52-08:00 (1797817492)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module the replay rows mount: a Proxy whose trap, for the member an add's walk reads (`mod`),
 * calls the secret module while the test has armed it, and notes every run, so a row can tell a replay
 * that ran the trap from one that did not.
 * @module api_test_1705_lazy_add_refusal/replayable
 */
import { self } from "@cldmv/slothlet/runtime";

export default {
	/**
	 * A plain container holding the Proxy, the shape the walk's own refusal reaches the add through.
	 */
	probed: new Proxy(
		{ a: 1 },
		{
			/**
			 * Calls the secret module for the read the walk makes of `mod`, and notes the run.
			 * @param {object} target - The proxy's target.
			 * @param {string|symbol} key - The member read.
			 * @returns {*} What the member answers.
			 */
			get(target, key) {
				if (key === "mod" && globalThis.__replayArmed) {
					globalThis.__replayTrapRan = (globalThis.__replayTrapRan ?? 0) + 1;
					void self.secret.peek();
				}
				return target[key];
			}
		}
	)
};
