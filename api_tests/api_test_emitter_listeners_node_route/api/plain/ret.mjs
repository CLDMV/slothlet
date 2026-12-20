/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_listeners_node_route/api/plain/ret.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T00:00:00-08:00 (1797667200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1761 — a class instance default alone in its file whose method returns an emitter.
 */
import { plainRet } from "../../lib/buses.mjs";

/** What the default is an instance of. */
class Source {
	/**
	 * The emitter.
	 * @returns {import("node:events").EventEmitter} The emitter.
	 */
	get() {
		return plainRet;
	}
}

export default new Source();
