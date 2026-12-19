/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_echo_sibling/guest/guest.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T14:29:34-08:00 (1797719374)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** What reading a member answers, or the error code reading it threw. */
const attempt = (fn) => {
	try {
		return fn();
	} catch (error) {
		return error.code ?? error.message;
	}
};

/** Reads the box module's default export as this module: its echo, its `store` directly and through the echo. */
export function probe() {
	const box = self.box;
	return {
		me: box.me === box,
		store: attempt(() => box.store),
		throughThis: attempt(() => box.me.store)
	};
}
