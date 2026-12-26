/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_json/guarded/guarded.mjs
 *	@Date: 2026-11-30T09:08:47-08:00 (1796058527)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T09:15:23-08:00 (1796058923)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Members a rule refuses the probe: a plain member, and one whose `toJSON` the probe may not read.
 * @module api_test_self_json.guarded
 */
export const open = { a: 1 };
export const secret = { b: 2 };
export const marked = {
	c: 3,
	toJSON() {
		return "from toJSON";
	}
};
