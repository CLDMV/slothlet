/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_code_caller/api/arrn/arrn.mjs
 *	@Date: 2026-12-28T05:02:24-08:00 (1798462944)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T05:02:24-08:00 (1798462944)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * An array of a function and an object with a method, beside a named export.
 * @module api_test_instance_member_code_caller.api.arrn.arrn
 */
import { self } from "@cldmv/slothlet/runtime";

export default [
	() => self.hop.who(),
	{
		x() {
			return self.hop.who();
		}
	}
];

export const extra = 1;
