/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_write_checks/data/inst.mjs
 *	@Date: 2026-12-13T01:05:50-08:00 (1797152750)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T01:51:12-08:00 (1797155472)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

class Holder {
	x = 1;
	get sx() {
		return 1;
	}
	set sx(value) {
		this.store = value;
	}
}
export default new Holder();
