/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1472_object_replace/api/data/obj.mjs
 *	@Date: 2026-12-18T01:07:57-08:00 (1797584877)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T01:22:13-08:00 (1797585733)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The issue's own shape: an object a file's default export holds, with a data member, a
 * string-keyed accessor, and a Buffer member.
 * @module api_test_1472_object_replace.api.data.obj
 */

export default {
	x: 1,
	buf: Buffer.from([1, 2, 3]),
	get sx() {
		return 1;
	},
	set sx(value) {}
};
