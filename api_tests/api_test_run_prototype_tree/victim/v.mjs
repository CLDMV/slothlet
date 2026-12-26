/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_prototype_tree/victim/v.mjs
 *	@Date: 2026-11-30T20:26:57-08:00 (1796099217)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T20:30:22-08:00 (1796099422)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A class with an array on its prototype, and a plain function with a prototype of its own.
 * @module api_test_run_prototype_tree.victim.v
 */

/** A class whose prototype a run changes. */
export class Account {
	/**
	 * @returns {number} The balance.
	 */
	balance() {
		return 100;
	}
}
Account.prototype.kinds = ["basic"];

/**
 * A plain function, whose `prototype` is an object of its own.
 * @returns {number} 1.
 */
export function echo() {
	return 1;
}
