/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_prototype/victim/v.mjs
 *	@Date: 2026-11-30T09:31:13-08:00 (1796059873)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:39:56-08:00 (1798825196)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A class with an array on its prototype.
 * @module api_test_run_prototype.victim.v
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
