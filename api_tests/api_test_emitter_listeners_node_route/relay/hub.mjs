/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_listeners_node_route/relay/hub.mjs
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
 * @fileoverview #1761 — a module mounted with `api.add` that reads an emitter a method of the root module returns and
 * hands it on to whoever calls it.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * The emitter, as this module holds it.
 * @param {string} name - `layRet` or `plainRet`.
 * @returns {import("node:events").EventEmitter} The emitter.
 */
export function get(name) {
	return name === "layRet" ? self.lay.ret.get() : self.plain.ret.get();
}
