/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_inherited_setter_run_reads/mod/shadow.mjs
 *	@Date: 2026-12-14T04:15:50-08:00 (1797250550)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T06:24:14-08:00 (1797258254)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A class instance whose own data member shadows the accessor its class holds on the prototype: deleting
 * the own one puts the accessor back, as plain JavaScript reads it.
 * @module api_tests/api_test_inherited_setter_run_reads/mod/shadow
 */

class Shadow {
	constructor() {
		this.sx = "own";
		this.store = 1;
	}
	get sx() {
		return this.store;
	}
	set sx(value) {
		this.store = value;
	}
}

export default new Shadow();
