/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1470_member_descriptor/api/box.mjs
 *	@Date: 2026-12-27T00:00:00+00:00 (1798329600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T19:46:59-08:00 (1798343219)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The `box` module of the member-descriptor fixture: its default export is a class instance holding one accessor,
 * `size`, on the class's own prototype, so the descriptor route to an accessor a module only reads through is probed
 * the way the issue names it (#1470).
 */
export default new (class {
	#size = 3;
	get size() {
		return this.#size;
	}
	set size(value) {
		this.#size = value;
	}
})();
