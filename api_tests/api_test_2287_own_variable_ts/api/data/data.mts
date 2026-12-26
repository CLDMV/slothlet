/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2287_own_variable_ts/api/data/data.mts
 *	@Date: 2026-12-23T12:30:00-08:00 (1798057800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T12:30:00-08:00 (1798057800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The TypeScript form of the module whose code changes what it exports through its own variables (#2287).
 * @module api_tests/api_test_2287_own_variable_ts/api/data/data
 */

export const acc: { count: number; nested: number; rep: { a: number }; arr: number[] } = { count: 1, nested: 1, rep: { a: 1 }, arr: [1] };

const CHANGES: Record<string, () => void> = {
	count: () => {
		acc.count = 9;
	},
	rep: () => {
		acc.rep = { a: 9 };
	},
	rep7: () => {
		acc.rep.a = 7;
	}
};

/**
 * Change nothing; an outside call into the file.
 * @returns {number} Zero.
 */
export function noop(): number {
	return 0;
}

/**
 * Make a change through the module's own variables.
 * @param {string} key - The change.
 * @returns {number} Zero.
 */
export function ch(key: string): number {
	CHANGES[key]();
	return 0;
}
