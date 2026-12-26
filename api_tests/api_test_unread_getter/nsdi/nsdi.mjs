/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_unread_getter/nsdi/nsdi.mjs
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
 * @fileoverview The data twin of the class instance: an instance whose accessor answers the holder's function, held as data.
 * @module api_tests/api_test_unread_getter/nsdi/nsdi
 */

import { held } from "../lib/held.mjs";
import { state } from "../lib/state.mjs";

/** The count the hand adds to its own runs. */
const ran = (key) => {
	state.runs[key] = (state.runs[key] ?? 0) + 1;
};

/** The class whose instances' `code` accessor answers the holder's function, as the getters' module's does. */
class Keeper {
	get code() {
		ran("code");
		return held.fn;
	}
}

/** The members: the instance held as data, and the hand. */
const members = {
	inst: new Keeper(),
	ihand() {
		ran("ihand");
		return held.fn;
	}
};

export default members;
