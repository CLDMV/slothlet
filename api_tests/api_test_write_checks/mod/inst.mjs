/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_write_checks/mod/inst.mjs
 *	@Date: 2026-12-12T15:46:05-08:00 (1797119165)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T15:46:05-08:00 (1797119165)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file whose default export is an instance of a class holding its accessors on the prototype.
 * @module api_tests/api_test_write_checks/mod/inst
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

export default new Holder();
