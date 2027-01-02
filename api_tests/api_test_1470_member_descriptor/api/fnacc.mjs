/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1470_member_descriptor/api/fnacc.mjs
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
 * The `fnacc` module of the member-descriptor fixture: its default export is a function holding one accessor of its
 * own, so the descriptor route to an exported function's accessor is probed the way the issue names it (#1470).
 */

/** The module variable the accessor's halves read and write. */
let tag = "T0";

/** The function the module exports, with the accessor defined on it. */
const fn = () => "called";

Object.defineProperty(fn, "tag", {
	get() {
		return tag;
	},
	set(value) {
		tag = value;
	},
	enumerable: true,
	configurable: true
});

export default fn;
