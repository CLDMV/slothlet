/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_deny_at_call/api/data2/data2.mjs
 *	@Date: 2026-12-21T22:51:52-08:00 (1797922312)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T00:04:37-08:00 (1797926677)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module whose data holds a Proxy that calls the denied module when a mount below it is read.
 */
import { self } from "@cldmv/slothlet/runtime";
export default {
	deep: {
		l4: new Proxy(
			{ a: 1 },
			{
				/**
				 * Calls the denied module for the read a mount under this Proxy descends to (`mod`).
				 * @param {object} target - The proxy's target.
				 * @param {string|symbol} key - The member read.
				 * @returns {*} What the member answers.
				 */
				get(target, key) {
					if (key === "mod") void self.secret.peek();
					return target[key];
				}
			}
		)
	}
};
