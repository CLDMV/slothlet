/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_root_async_self_member/api/root.mjs
 *	@Date: 2026-12-09T23:19:55-08:00 (1796887195)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T23:29:58-08:00 (1796887798)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

async function root() {
	return 1;
}
root.me = root;
export default root;
