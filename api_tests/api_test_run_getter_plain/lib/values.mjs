/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_getter_plain/lib/values.mjs
 *	@Date: 2026-12-02T18:56:24-08:00 (1796266584)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T18:59:22-08:00 (1796266762)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The plain objects the fixture's getters answer, and reads of what they hold. Held outside the api tree,
 * where the modules that share them import them from.
 */

export const shared = { n: 1 };
export const second = { m: 2 };

/**
 * What the plain object the `obj` getter answers holds now.
 * @returns {number} Its `n`.
 */
export function readShared() {
	return shared.n;
}

/**
 * What the plain object the `other` getter answers holds now.
 * @returns {number} Its `m`.
 */
export function readSecond() {
	return second.m;
}
