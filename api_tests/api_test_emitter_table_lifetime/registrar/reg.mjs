/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_table_lifetime/registrar/reg.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T00:00:00-08:00 (1797753600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1761 — registers a listener of this file's own on the long-lived emitter, and takes it off again.
 */

/** The listener this file registered. */
let mine;

/**
 * Register a listener on the emitter.
 * @returns {string} A marker.
 */
export function register() {
	mine = function lifetimeListener() {
		return "secret";
	};
	globalThis.__s1761LifetimeBus.on("evt", mine);
	return "registered";
}

/**
 * Take the listener off the emitter.
 * @returns {string} A marker.
 */
export function unregister() {
	globalThis.__s1761LifetimeBus.removeListener("evt", mine);
	mine = undefined;
	return "unregistered";
}
