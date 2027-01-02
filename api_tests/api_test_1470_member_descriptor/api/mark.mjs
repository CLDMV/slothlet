/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1470_member_descriptor/api/mark.mjs
 *	@Date: 2026-12-28T02:26:00+00:00 (1798424760)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:12-08:00 (1798824792)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The `mark` module of the member-descriptor fixture: its default export is a class instance whose accessor reads a
 * plain module variable, no private field, so the descriptor route to a class instance's accessor is probed without
 * the private-field refusal of `box` (#1470).
 */

/** The module variable the accessor's halves read and write. */
let mark = "M0";

export default new (class {
	get mark() {
		return mark;
	}
	set mark(value) {
		mark = value;
	}
})();
