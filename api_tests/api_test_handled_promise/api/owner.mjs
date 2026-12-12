/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_handled_promise/api/owner.mjs
 *	@Date: 2026-11-30T20:09:17-08:00 (1796098157)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T20:11:13-08:00 (1796098273)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Returns promises that reject: one the file handles itself, one it leaves for its caller.
 * @module api_test_handled_promise/owner
 */

/**
 * A rejected promise the file attaches its own handler to before handing it back.
 * @returns {Promise<never>} The file's own promise, already handled.
 */
export function handled() {
	const p = Promise.reject(new Error("handled by the file"));
	p.catch(() => {});
	return p;
}

/**
 * A rejected promise the file hands back with no handler of its own.
 * @returns {Promise<never>} The file's own promise, unhandled.
 */
export function unhandled() {
	return Promise.reject(new Error("left to the caller"));
}
