/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_heir_edges/api/data/hold.mjs
 *	@Date: 2026-12-12T05:50:00-08:00 (1797083400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T05:50:00-08:00 (1797083400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object held under a symbol key, which has no api path of its own: a data member and a setter.
 * @module api_test_heir_edges.api.data.hold
 */

import { held } from "../../lib/state.mjs";

export const SYMBOL = Symbol.for("slothlet.test.heir.edges.hold");

export default {
	[SYMBOL]: {
		x: 7,
		set sx(value) {
			held.state = value;
		}
	}
};
