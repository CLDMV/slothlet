/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_getter_plain_edge/api/holder/holder.mjs
 *	@Date: 2026-12-03T04:38:00-08:00 (1796301480)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-03T04:38:00-08:00 (1796301480)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module exporting member getters that answer plain objects of their own: `obj` and `chained` (which
 * answers what `obj` answers, read off its receiver) answer the same one, and `list` answers an array.
 */
import { shared, sharedList } from "../../lib/values.mjs";

export const holder = {
	get obj() {
		return shared;
	},
	get chained() {
		return this.obj;
	},
	get list() {
		return sharedList;
	}
};
