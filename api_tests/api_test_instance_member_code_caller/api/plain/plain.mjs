/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_code_caller/api/plain/plain.mjs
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
 * A class instance members are added to from outside.
 * @module api_test_instance_member_code_caller.api.plain.plain
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * The class of the default instance.
 */
class P {
	before() {
		return self.hop.who();
	}
}

export default new P();
