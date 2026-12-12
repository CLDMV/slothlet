/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_heir_edges/api/data/check.mjs
 *	@Date: 2026-12-12T00:50:00-08:00 (1797065400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T00:50:00-08:00 (1797065400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Reports the state the object's setter changed.
 * @module api_test_heir_edges.api.data.check
 */

import { held } from "../../lib/state.mjs";

/** @returns {string} The state. */
export function state() {
	return held.state;
}
