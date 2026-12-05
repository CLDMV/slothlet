/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_getter_plain/api/holder/holder.mjs
 *	@Date: 2026-12-02T18:56:25-08:00 (1796266585)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T18:59:21-08:00 (1796266761)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module exporting a member getter that answers a plain object of its own, the plain object it answers
 * being reachable through the getter alone.
 */
import { shared, second } from "../../lib/values.mjs";

export const holder = {
	get obj() {
		return shared;
	},
	get again() {
		return shared;
	},
	get other() {
		return second;
	}
};
