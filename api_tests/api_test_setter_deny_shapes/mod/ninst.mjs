/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_setter_deny_shapes/mod/ninst.mjs
 *	@Date: 2026-12-12T07:25:01-08:00 (1797089101)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T07:25:01-08:00 (1797089101)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file that exports an instance of a class by name.
 * @module api_tests/api_test_setter_deny_shapes/mod/ninst
 */

class Holder {
	d = 1;
	store = 1;
	get sx() {
		return this.store;
	}
	set sx(value) {
		this.store = value;
	}
	set so(value) {
		this.store = value;
	}
}

/** The instance. */
export const obj = new Holder();

/** A data member beside it. */
export const y = 1;
