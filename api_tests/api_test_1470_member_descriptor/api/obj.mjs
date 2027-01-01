/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1470_member_descriptor/api/obj.mjs
 *	@Date: 2026-12-28T06:36:24+00:00 (1798439784)
 *	@Author: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:12-08:00 (1798824792)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The `obj` module of the member-descriptor fixture: its default export is a plain object, so a definition and a
 * copy made through the node can be told from what the module's own object holds. The raw object is held under a
 * global symbol, so a probe can read what the module's own object holds without a second instance of the module.
 */

/** The object the module exports, held so its raw shape can be probed. */
const body = {
	a: 1,
	w: "obj",
	ping() {
		return 1;
	}
};

globalThis[Symbol.for("t2482.obj")] = body;

export default body;
