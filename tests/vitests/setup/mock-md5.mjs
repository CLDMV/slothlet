/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/mock-md5.mjs
 *	@Date: 2026-12-29T13:34:49-08:00 (1798580089)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:08-08:00 (1798825388)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A stub md5 for suites that substitute the hash function.
 * @module tests/vitests/setup/mock-md5
 */

/**
 * A stub md5: a readable marker carrying the input's length.
 * @param {string} input - The input that would be hashed.
 * @returns {string} The stub hash.
 */
export function mockMd5(input) {
	return "mock-md5-hash-" + input.length;
}
