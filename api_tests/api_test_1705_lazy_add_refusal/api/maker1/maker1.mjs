/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_lazy_add_refusal/api/maker1/maker1.mjs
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
 * The first maker of the shared-window rows: a module that starts two adds from its own code, the
 * refused shape's first and a plain one whose module pauses at the test's gate, so two adds made by one
 * module are in flight with both their windows open. Its own Proxy is the container the refused shape's
 * add mounts under, the way the walked modules of the #1705 repro are.
 * @module api_test_1705_lazy_add_refusal/maker1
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
	 * Start the refused shape's add, then a plain add whose module pauses at the gate, both from this
	 * module's own code.
	 * @param {string} refusedDir - The folder the refused shape's add mounts from.
	 * @param {string} plainDir - The folder the plain add mounts from.
	 * @returns {{refused: Promise<string>, plain: Promise<string>}} The adds' promises, unawaited.
	 */
	startPair(refusedDir, plainDir) {
		// The reads the adds' own path resolution makes of `deep.mod` run inside this call's application,
		// before either add's walk window opens: a call queued there is nobody's to collect until an
		// application of it happens to land in a window. While the row holds the trap (lazy), the walk's
		// own windowed read is the one that fires it.
		const hold = globalThis.__walkHoldMaker === true;
		if (hold) globalThis.__walkHoldActive = true;
		try {
			const refused = self.slothlet.api.add("maker1.deep.mod", refusedDir);
			const plain = self.slothlet.api.add("maker1.pairB", plainDir);
			return { refused, plain };
		} finally {
			if (hold) globalThis.__walkHoldActive = false;
		}
	}
};
