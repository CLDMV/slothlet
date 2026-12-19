/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_inherited_setter_run_reads/mod/inst.mjs
 *	@Date: 2026-12-14T03:20:37-08:00 (1797247237)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T06:24:13-08:00 (1797258253)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A class instance whose accessors sit on the prototype: a getter and setter pair, a setter alone, and a
 * getter alone.
 * @module api_tests/api_test_inherited_setter_run_reads/mod/inst
 */

class Holder {
	store = 1;
	viaGiven;
	get sx() {
		return this.store;
	}
	set sx(value) {
		this.store = value;
	}
	set so(value) {
		this.store = value;
	}
	get only() {
		return this.store;
	}
}

export default new Holder();
