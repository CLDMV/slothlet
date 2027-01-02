/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lifted_objects/layouts/dup-getter/h/b.mjs
 *	@Date: 2026-12-12T17:02:12-08:00 (1797123732)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:37:18-08:00 (1798825038)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The second of two files exporting the same name, with its own field value.
 * @module api_test_lifted_objects/layouts/dup-getter/h/b
 */

export const acc = {
	_v: 1,
	get v() {
		return this._v;
	}
};
