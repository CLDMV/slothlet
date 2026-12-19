/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_setter_deny_suffix/data/obj.mjs
 *	@Date: 2026-12-11T21:47:44-08:00 (1797054464)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T14:13:01-08:00 (1797199981)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object with a data member `x` and an accessor `sx` over it.
 * @module api_test_setter_deny_suffix/data/obj
 */

export default {
	x: 1,
	get sx() {
		return this.x;
	},
	set sx(value) {
		this.x = value;
	}
};
