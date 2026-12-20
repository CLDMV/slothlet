/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_listeners_node_route/api/lay/ret.mjs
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
 * @fileoverview #1761 — a class instance default whose method returns an emitter, with a named export beside the
 * default (a layer).
 */
import { layRet } from "../../lib/buses.mjs";

/** What the default is an instance of. */
class Source {
	/**
	 * The emitter.
	 * @returns {import("node:events").EventEmitter} The emitter.
	 */
	get() {
		return layRet;
	}
}

export default new Source();

/** A named export beside the default. */
export const n = 5;
