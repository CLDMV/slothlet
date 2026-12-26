/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_merge/add/h/box.mjs
 *	@Date: 2026-12-20T23:56:19-08:00 (1797839779)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T00:02:33-08:00 (1797840153)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A default-export object whose getters count their runs, for the rows that check a merge runs none.
 */

const COUNTS = Symbol.for("slothlet.test.i1846.counts");
const bump = (name) => {
	const counts = (globalThis[COUNTS] ??= {});
	counts[name] = (counts[name] ?? 0) + 1;
};

export default {
	get live2() {
		bump("add.live2");
		return "a";
	},
	nested: {
		get deep2() {
			bump("add.deep2");
			return "ad";
		}
	},
	plain2: 2
};
