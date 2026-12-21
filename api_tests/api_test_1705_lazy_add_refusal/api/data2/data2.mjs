/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_lazy_add_refusal/api/data2/data2.mjs
 *	@Date: 2026-12-19T10:39:06-08:00 (1797705546)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T10:47:35-08:00 (1797706055)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module of the #1705 repro: its export holds two Proxy members whose traps reach the secret module from
 * the read the add's walk makes of the mount it places under them — one by a call, one by a read that runs a
 * getter — so the walk runs the module's code on another module's nodes while it places the mount.
 * @module api_test_1705_lazy_add_refusal/data2
 */
import { self } from "@cldmv/slothlet/runtime";

export default {
	deep: {
		l4: new Proxy(
			{ a: 1 },
			{
				/**
				 * Calls the secret module for the read a mount under this Proxy descends to (`mod`), so the add's own
				 * walk runs a cross-module call of the module's own while it walks. Only that key triggers the call.
				 * @param {object} target - The proxy's target.
				 * @param {string|symbol} key - The member read.
				 * @returns {*} What the member answers.
				 */
				get(target, key) {
					if (key === "mod") void self.secret.peek();
					return target[key];
				}
			}
		),
		l5: new Proxy(
			{ a: 1 },
			{
				/**
				 * Reads the secret module's getter for the read a mount under this Proxy descends to (`mod`), so the
				 * add's own walk runs a read of another module's node that runs that module's code while it walks. Only
				 * that key triggers the read.
				 * @param {object} target - The proxy's target.
				 * @param {string|symbol} key - The member read.
				 * @returns {*} What the member answers.
				 */
				get(target, key) {
					if (key === "mod") void self.secret.vault.acc;
					return target[key];
				}
			}
		)
	}
};
