/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1470_member_descriptor/api/deep/fn.mjs
 *	@Date: 2026-12-28T06:36:24+00:00 (1798439784)
 *	@Author: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T06:36:24+00:00 (1798439784)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The `deep.fn` module of the member-descriptor fixture: its default export is a function holding one accessor of
 * its own, so the descriptor route to an exported function's accessor is probed the way the issue names it (#1470).
 * The function is held under a global symbol, so a probe can read what the function holds without a second instance
 * of the module.
 */

/** The module variable the accessor's halves read and write. */
let tag = "T";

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

globalThis[Symbol.for("t2482.fn")] = fn;

export default fn;
