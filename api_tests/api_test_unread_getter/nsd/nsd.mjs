/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unread_getter/nsd/nsd.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T15:54:34-08:00 (1797810874)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The data twin of the getters' module: the holder's function and promise held as data members, beside the hands.
 * @module api_tests/api_test_unread_getter/nsd/nsd
 */

import { held } from "../lib/held.mjs";
import { state } from "../lib/state.mjs";

/** The count the hand adds to its own runs. */
const ran = (key) => {
	state.runs[key] = (state.runs[key] ?? 0) + 1;
};

/** The members: the data members first, then the hands. */
const members = {
	go: held.fn,
	pgo: null,
	dhand() {
		ran("dhand");
		return held.fn;
	},
	dbound() {
		return held.fn.bind(null);
	},
	fill() {
		members.pgo = held.make();
		return true;
	}
};

export default members;
