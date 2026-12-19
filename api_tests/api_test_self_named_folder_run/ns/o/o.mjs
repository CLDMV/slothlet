/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_named_folder_run/ns/o/o.mjs
 *	@Date: 2026-12-10T06:00:00-08:00 (1796911200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T06:00:00-08:00 (1796911200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

const o = {
	x: 1,
	f() {
		return "f";
	}
};
export default o;
export { o as obj };
export const extra = 2;
