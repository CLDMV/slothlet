/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_inherited_members/elsewhere.mjs
 *	@Date: 2026-11-04T21:15:39-08:00 (1793855739)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:36:27-08:00 (1798824987)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Target of the deny rule in the inherited-member tests (#630): a rule about another path must not
 * change how an `Object.prototype` member answers.
 * @module api_test_inherited_members/elsewhere
 */

/** @returns {string} "pong". */
export function ping() {
	return "pong";
}
