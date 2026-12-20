/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_listeners_node_route/api/registrar/reg.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T02:28:03-08:00 (1797762483)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #700 / #1761 — the code that registers a listener on each shared emitter, each marking its run on
 * `globalThis.__s1761Runs`, so the listener table of each holds this file's code.
 */
import * as buses from "../../lib/buses.mjs";

/**
 * Register one listener on each emitter, a new function for each.
 * @param {string} [evt="evt"] - The event.
 * @returns {string} A marker.
 */
export function register(evt = "evt") {
	for (const bus of Object.values(buses)) {
		bus.on(evt, function registrarListener() {
			globalThis.__s1761Runs = (globalThis.__s1761Runs ?? 0) + 1;
			return "secret";
		});
	}
	return "registered";
}

/**
 * Remove every listener the fixture registered.
 * @returns {string} A marker.
 */
export function clear() {
	for (const bus of Object.values(buses)) bus.removeAllListeners();
	return "cleared";
}
