/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1752_return_this/plain.mjs
 *	@Date: 2026-12-22T15:00:48-08:00 (1797980448)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T15:02:23-08:00 (1797980543)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The plain twin: an object (no class) whose method returns `this`, so the rows hold the fix to the
 * identity path a class instance's handback takes and not to "a method returns something".
 */
const plain = {
	self() {
		return this;
	}
};
export default plain;
