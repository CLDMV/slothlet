/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lazy_spread_unloaded_child/alpha/alpha.mjs
 *	@Date: 2026-12-09T01:56:47-08:00 (1796810207)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T02:25:48-08:00 (1796811948)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Stores closures on a global for the host, with the api captured from the host's call, so the host
 * can spread a loaded folder and register a promise reaction through the module's code.
 * @param {object} api - The api the host hands in.
 * @returns {string} A marker.
 */
export default function store(api) {
	globalThis.spreadStoredClosure = () => ({ ...api.ns });
	globalThis.spreadUserThen = () => {
		Promise.resolve().then(() => {
			globalThis.spreadUserThenRan = true;
		});
	};
	return "stored";
}
