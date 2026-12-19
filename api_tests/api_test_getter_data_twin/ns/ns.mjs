/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_data_twin/ns/ns.mjs
 *	@Date: 2026-12-19T13:34:00-08:00 (1797716040)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T13:59:49-08:00 (1797717589)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Two objects of the same shape: one stored as the data member `d`, one a getter `n` answers. The getter
 * answers the same object on every read, so a change through it is seen on the next read as a change to `d` is.
 * @module api_tests/api_test_getter_data_twin/ns/ns
 */

/**
 * An object of the twins' shape: a string, a function, and a nested object holding the same.
 * @returns {object} The object.
 */
const shape = () => ({
	s: "value",
	fn() {
		return 1;
	},
	inner: {
		t: "deep",
		g() {
			return 2;
		}
	}
});

/** The object the getter answers. */
const held = shape();

/** The default export: the data twin `d` and the getter twin `n`. */
export default {
	d: shape(),
	get n() {
		return held;
	}
};
