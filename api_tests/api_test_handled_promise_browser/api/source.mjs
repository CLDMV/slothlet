/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_handled_promise_browser/api/source.mjs
 *	@Date: 2026-11-30T22:06:22-08:00 (1796105182)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T22:32:04-08:00 (1796106724)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Rejected promises a file hands back in a browser: handled with `.catch()`, handled only with `await`, or not at all
 * (#745).
 * @module api_test_handled_promise_browser/source
 */

/**
 * A rejected promise the file attaches `.catch()` to.
 * @returns {Promise<never>} The promise.
 */
export function handled() {
	const p = Promise.reject(new Error("handled"));
	p.catch(() => {});
	return p;
}

/**
 * A rejected promise the file handles only by awaiting it.
 * @returns {Promise<never>} The promise.
 */
export function awaited() {
	const p = Promise.reject(new Error("awaited"));
	(async () => {
		try {
			await p;
		} catch {
			// handled
		}
	})();
	return p;
}

/**
 * A rejected promise nobody handles.
 * @returns {Promise<never>} The promise.
 */
export function unhandled() {
	return Promise.reject(new Error("unhandled"));
}
