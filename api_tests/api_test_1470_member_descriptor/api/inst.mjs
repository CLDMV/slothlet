/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1470_member_descriptor/api/inst.mjs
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
 * The `inst` module of the member-descriptor fixture: its default export is a class instance, so a definition made
 * through the node can be told from what the instance itself holds. The raw instance is held under a global symbol,
 * so a probe can read what the instance holds without a second instance of the module.
 */

/** The instance the module exports, held so its raw shape can be probed. */
const body = new (class {
	a = 1;
	ping() {
		return 1;
	}
})();

globalThis[Symbol.for("t2482.inst")] = body;

export default body;
