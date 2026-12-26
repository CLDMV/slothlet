/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_exact_key_deny/api/trapped/trapped.mjs
 *	@Date: 2026-12-22T04:33:21-08:00 (1797942801)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T07:39:16-08:00 (1797953956)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module exporting a Proxy of its own that counts the runs of its descriptor trap.
 * @module api_tests/api_test_run_exact_key_deny/api/trapped
 */

let runs = 0;

/** The Proxy. @type {object} */
export const dProxy = new Proxy(
	{ inner: { k: 1, nested: { z: 1 } } },
	{
		getOwnPropertyDescriptor(target, key) {
			runs++;
			return Reflect.getOwnPropertyDescriptor(target, key);
		}
	}
);

/**
 * How often the descriptor trap has run.
 * @returns {number} The count.
 */
export function traps() {
	return runs;
}
