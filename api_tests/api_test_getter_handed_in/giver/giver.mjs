/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_handed_in/giver/giver.mjs
 *	@Date: 2026-12-20T02:27:11-08:00 (1797762431)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:35:59-08:00 (1798824959)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module that hands `ns` an object holding a function that calls `target`.
 * @module api_tests/api_test_getter_handed_in/giver/giver
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Hand `ns` an object whose function calls `target.ping`.
 * @returns {*} What `ns.keep` answered.
 */
export const give = () =>
	self.ns.keep({
		fn() {
			return self.target.ping();
		}
	});
