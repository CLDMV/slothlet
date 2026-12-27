/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_builtin_run_view/api/abs.mjs
 *	@Date: 2026-12-27T13:06:12-08:00 (1798405572)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T13:49:25-08:00 (1798408165)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An `ArrayBuffer` subclass with a private field and a method reading it, exported as its default.
 * @module api_tests/api_test_run_builtin_run_copy/api/abs
 */
class Block extends ArrayBuffer {
	#s = 7;
	sec() {
		return this.#s;
	}
}
export default new Block(8);
