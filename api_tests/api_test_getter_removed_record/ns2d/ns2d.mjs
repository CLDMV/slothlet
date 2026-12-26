/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_removed_record/ns2d/ns2d.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T16:51:38-08:00 (1797814298)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module whose data member and hand answer the shared function.
 * @module api_tests/api_test_getter_removed_record/ns2d/ns2d
 */

import { held } from "../lib/held.mjs";
/** The members: the hand, and the data member while the state keeps it. */
const members = {
	dhand() {
		return held.fn;
	}
};
members.dg = held.fn;

export default members;
