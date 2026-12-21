/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1756_compiled_under_own_name/api/ns/probe.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T02:06:25-08:00 (1797761185)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The leaf that reads the stack while its call runs, and while its module adds a leaf (#1756): the
 * host's own reader runs at each point, so the frames the walk makes of it are read where the frames are on the
 * stack.
 *
 * @module api_tests/api_test_1756_compiled_under_own_name/api/ns/probe
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Read the stack inside this call, and again inside the api manager's own work adding a leaf.
 * @param {function(string): *} run - The reader the host handed in; `"call"` inside the call, `"add"` inside the add.
 * @returns {{call: *, add: *}} What the reader answered at each point.
 * @public
 */
export async function probe(run) {
	const call = run("call");
	let add = null;
	await self.slothlet.api.add("extra", {
		get marker() {
			add = run("add");
			return 1;
		}
	});
	return { call, add };
}
