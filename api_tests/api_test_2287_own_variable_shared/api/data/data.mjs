/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2287_own_variable_shared/api/data/data.mjs
 *	@Date: 2026-12-25T17:48:30-08:00 (1798249710)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T00:04:30-08:00 (1798272270)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A class instance and an object with a function that another file holds.
 * @module api_tests/api_test_2287_own_variable_shared/api/data/data
 */

/** A class whose method the instance inherits. */
class Box {
	/**
	 * Answer one.
	 * @returns {number} One.
	 */
	meth() {
		return 1;
	}
}

export const box = new Box();

export const acc = { arrow: () => 1 };

globalThis.__shared2287 = { ...globalThis.__shared2287, box, acc };

/**
 * Change nothing; loads the file.
 * @returns {number} Zero.
 */
export function noop() {
	return 0;
}

/**
 * Replace the object's function through this file's own variable.
 * @returns {number} Zero.
 */
export function swap() {
	acc.arrow = () => 2;
	return 0;
}
