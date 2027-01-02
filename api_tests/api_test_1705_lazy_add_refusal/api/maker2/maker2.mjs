/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_lazy_add_refusal/api/maker2/maker2.mjs
 *	@Date: 2026-12-20T12:50:41-08:00 (1797799841)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T13:24:14-08:00 (1797801854)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The second maker of the shared-window rows: a module that starts the refused shape's add from its own
 * code, mounting under its own Proxy the way the walked modules of the #1705 repro are.
 * @module api_test_1705_lazy_add_refusal/maker2
 */
import { self } from "@cldmv/slothlet/runtime";

export default {
	/**
	 * A Proxy whose trap, for the member an add's walk reads (`mod`), calls the denied module while the
	 * test has armed it, so the add's own walk runs this module's cross-module call.
	 */
	deep: new Proxy(
		{ a: 1 },
		{
			/**
			 * Calls the secret module for the read the walk makes of `mod`, once per arm: the framework's
			 * own tree walks after the add read the same members, and a call one of them made outside
			 * every walk window is nobody's to collect.
			 * @param {object} target - The proxy's target.
			 * @param {string|symbol} key - The member read.
			 * @returns {*} What the member answers.
			 */
			get(target, key) {
				if (key === "mod" && globalThis.__walkArmed && globalThis.__walkShot !== true && globalThis.__walkHoldActive !== true) {
					globalThis.__walkShot = true;
					void self.secret.peek();
				}
				return target[key];
			}
		}
	),

	/**
	 * Start the refused shape's add from this module's own code. The promise rides in a plain object, so a
	 * lazy host call — which answers as a promise of the leaf's return — never awaits the add itself.
	 * @param {string} refusedDir - The folder the add mounts from.
	 * @returns {{add: Promise<string>}} The add's promise, unawaited.
	 */
	startRefused(refusedDir) {
		// The read the add's own path resolution makes of `deep.mod` runs inside this call's application,
		// before the add's walk window opens: a call queued there is nobody's to collect until an
		// application of it happens to land in a window. While the row holds the trap (lazy), the walk's
		// own windowed read is the one that fires it.
		const hold = globalThis.__walkHoldMaker === true;
		if (hold) globalThis.__walkHoldActive = true;
		try {
			return { add: self.slothlet.api.add("maker2.deep.mod", refusedDir) };
		} finally {
			if (hold) globalThis.__walkHoldActive = false;
		}
	}
};
