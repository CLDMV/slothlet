/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_handled_promise_cases/api/fresh.mjs
 *	@Date: 2026-11-30T21:28:34-08:00 (1796102914)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T22:32:05-08:00 (1796106725)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A file only one case calls, so in lazy mode its first call arrives before it has loaded.
 * @module api_test_handled_promise_cases/fresh
 */

/**
 * A rejected promise the file handled.
 * @returns {Promise<never>} The promise.
 */
export function handled() {
	const p = Promise.reject(new Error("fresh"));
	p.catch(() => {});
	return p;
}

/**
 * A rejected promise nobody handled.
 * @returns {Promise<never>} The promise.
 */
export function unhandled() {
	return Promise.reject(new Error("fresh unhandled"));
}
