/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_lazy_add_refusal/api/thrower/thrower.mjs
 *	@Date: 2026-12-19T19:33:00-08:00 (1797737580)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T20:06:30-08:00 (1797739590)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The thrower of the #1705 repro: a module whose own call reaches the denied module, so the host's call to it
 * queues a refusal of its own while an add runs — a call nothing about the add made.
 * @module api_test_1705_lazy_add_refusal/thrower
 */
import { self } from "@cldmv/slothlet/runtime";

export default {
	/**
	 * A callable leaf the host calls, which calls the denied module from the thrower's own code.
	 * @returns {Promise<string>} What the denied call answers, or its refusal.
	 */
	hit() {
		return self.secret.peek();
	}
};
