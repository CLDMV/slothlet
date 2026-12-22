/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_nodes/api/data/data.mjs
 *	@Date: 2026-12-14T10:08:23-08:00 (1797271703)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T20:27:54-08:00 (1797654474)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A plain object export that holds a module's own Proxy with a getter, whose keys list in the order the target holds them.
 * @module api_test_instance_member_nodes.api.data.data
 */
export default {
	inner: new Proxy(
		{
			str: "S",
			box: { s: "B" },
			get g() {
				return 1;
			}
		},
		{}
	)
};
