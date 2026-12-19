/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_nodes/api/boomy/boomy.mjs
 *	@Date: 2026-12-14T12:29:16-08:00 (1797280156)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T20:27:53-08:00 (1797654473)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A plain object export whose getter throws an error that carries the code a refusal carries, which is not one.
 * @module api_test_instance_member_nodes.api.boomy.boomy
 */
export default {
	x: 1,
	get boom() {
		throw Object.assign(new Error("the module's own error"), { code: "PERMISSION_DENIED" });
	}
};
