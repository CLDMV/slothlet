/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unread_getter/nsdn/nsdn.mjs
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
 * @fileoverview The data twin of the nested getters: the holder's function held as data beneath data, beside the hand.
 * @module api_tests/api_test_unread_getter/nsdn/nsdn
 */

import { held } from "../lib/held.mjs";
import { state } from "../lib/state.mjs";

/** The count the hand adds to its own runs. */
const ran = (key) => {
	state.runs[key] = (state.runs[key] ?? 0) + 1;
};

/** The members: the function held as data beneath data, and the hand. */
const members = {
	douter: { dinner: held.fn },
	nhand() {
		ran("nhand");
		return held.fn;
	}
};

export default members;
