/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_load_context_browser/api/near/plain.mjs
 *	@Date: 2026-12-12T09:59:16-08:00 (1797098356)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T09:59:16-08:00 (1797098356)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * A node with a value, a member to write to, a member to delete and a call that tells who called it.
 * @type {object}
 */
export default {
	token: "TOKEN",
	bag: { x: 0 },
	gone: 1,
	/**
	 * Answer with the path of the leaf that called, or null when the host did.
	 * @returns {string} The answer.
	 */
	call() {
		return `RESULT by ${JSON.stringify(self.slothlet.metadata?.caller?.()?.path ?? null)}`;
	}
};
