/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lifted_objects/layouts/dup-getter/h/a.mjs
 *	@Date: 2026-12-12T17:02:12-08:00 (1797123732)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T17:51:30-08:00 (1797126690)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The first of two files exporting one name: an accessor whose field the merge must not touch.
 * @module api_test_lifted_objects/layouts/dup-getter/h/a
 */

export const acc = {
	_v: 0,
	get v() {
		return this._v;
	}
};

// The file's own export, kept where a test reads it: the build must never write into it.
(globalThis.lifted_own ??= {})["dup-getter"] = acc;
