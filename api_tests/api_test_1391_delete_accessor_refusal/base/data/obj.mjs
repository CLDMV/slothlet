/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1391_delete_accessor_refusal/base/data/obj.mjs
 *	@Date: 2026-12-18T06:22:29-08:00 (1797603749)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T23:23:49-08:00 (1797751429)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The object the delete is made on: a data member and a getter and setter pair over a closure value
 *   (issue #1391's shape).
 * @module api_tests/api_test_1391_delete_accessor_refusal/base/data/obj
 */

let stored = 1;

export default {
	x: 1,
	get sx() {
		return stored;
	},
	set sx(value) {
		stored = value;
	}
};
