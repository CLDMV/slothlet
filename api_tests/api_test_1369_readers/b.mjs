/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_readers/b.mjs
 *	@Date: 2026-12-25T12:42:24-08:00 (1798231344)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T12:42:24-08:00 (1798231344)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** @returns {{then: function}} A thenable whose `then` reads `v` at each call, or answers its refusal's code. */
export function give() {
	return {
		then(resolve) {
			try {
				resolve(self.v.read());
			} catch (error) {
				resolve(error.code);
			}
		}
	};
}
