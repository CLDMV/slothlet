/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_handled_promise_cases/api/callable/reject-once.mjs
 *	@Date: 2026-11-30T21:39:18-08:00 (1796103558)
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
 * A file whose default export is the function its node calls: in lazy mode a first call waits for the file and is then
 * handed on (#745).
 * @module api_test_handled_promise_cases/callable/reject-once
 */

/**
 * A rejected promise the file handled, or one nobody handled.
 * @param {boolean} [handle=true] - Whether the file handles it.
 * @returns {Promise<never>} The promise.
 */
export default function rejectOnce(handle = true) {
	const p = Promise.reject(new Error(handle ? "callable handled" : "callable unhandled"));
	if (handle) p.catch(() => {});
	return p;
}
