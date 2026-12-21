/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_lazy_add_refusal/api/maker3/maker3.mjs
 *	@Date: 2026-12-20T12:50:47-08:00 (1797799847)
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
 * The third maker of the shared-window rows: a module that starts a plain add from its own code.
 * @module api_test_1705_lazy_add_refusal/maker3
 */
import { self } from "@cldmv/slothlet/runtime";

export default {
	/**
	 * Start a plain add from this module's own code. The promise rides in a plain object, so a lazy host
	 * call — which answers as a promise of the leaf's return — never awaits the add itself.
	 * @param {string} plainDir - The folder the add mounts from.
	 * @returns {{add: Promise<string>}} The add's promise, unawaited.
	 */
	startPlain(plainDir) {
		return { add: self.slothlet.api.add("maker3.b", plainDir) };
	}
};
