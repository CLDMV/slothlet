/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_shared_fn/nsd/nsd.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:36:04-08:00 (1798824964)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The data twin of `ns`: a data member holding the shared function, and a hand that answers it.
 * @module api_tests/api_test_getter_shared_fn/nsd/nsd
 */

/** The module-level object holding the function the instances of this file hold. */
const G = {
	fn() {
		return "ran";
	}
};

/** How a hand-out wraps the function: as itself, or inside an object. */
const WAYS = {
	direct: (fn) => fn,
	object: (fn) => ({ fn })
};

export default {
	dg: G.fn,
	/**
	 * Hand the shared function out, as the data twin's hand does.
	 * @param {boolean} [inside=false] - Whether to put it inside an object.
	 * @returns {*} The function, as itself or in an object.
	 */
	dhand(inside = false) {
		return WAYS[inside ? "object" : "direct"](G.fn);
	}
};
