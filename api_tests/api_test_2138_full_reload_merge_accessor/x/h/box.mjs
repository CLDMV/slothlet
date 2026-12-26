/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2138_full_reload_merge_accessor/x/h/box.mjs
 *	@Date: 2026-12-22T13:54:00-08:00 (1797976440)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T14:07:32-08:00 (1797977252)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

export default {
	xonly: 3,
	get me() {
		return this.xonly;
	}
};
