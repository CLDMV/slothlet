/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2287_own_variable_shared/api/other/other.mjs
 *	@Date: 2026-12-25T18:00:00-08:00 (1798250400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T18:00:00-08:00 (1798250400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file that exports an array holding objects other files export.
 * @module api_tests/api_test_2287_own_variable_shared/api/other/other
 */

export const refs = { list: [] };

/**
 * Hold the other files' objects.
 * @returns {number} How many there are.
 */
export function fill() {
	const { dflt, box, acc } = globalThis.__shared2287;
	refs.list = [dflt, box, acc];
	return refs.list.length;
}

/**
 * Hand out the object the default file exports.
 * @returns {object} The object.
 */
export function give() {
	return globalThis.__shared2287.dflt;
}

/**
 * Change nothing; an outside call into this file.
 * @returns {number} Zero.
 */
export function noop() {
	return 0;
}

/**
 * Replace the data file's functions through the objects held here: the instance gets a `meth` of its own.
 * @returns {number} Zero.
 */
export function swap() {
	globalThis.__shared2287.acc.arrow = () => 3;
	globalThis.__shared2287.box.meth = () => 9;
	return 0;
}
