/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_inherited_setter_run_reads/mod/me.mjs
 *	@Date: 2026-12-14T04:15:50-08:00 (1797250550)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T06:24:14-08:00 (1797258254)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *

/**
 * @fileoverview A class instance whose getter answers the instance itself.
 * @module api_tests/api_test_inherited_setter_run_reads/mod/me
 */

class Me {
	store = 1;
	get me() {
		return this;
	}
}

export default new Me();
