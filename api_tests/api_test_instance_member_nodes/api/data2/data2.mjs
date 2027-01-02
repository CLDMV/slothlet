/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_nodes/api/data2/data2.mjs
 *	@Date: 2026-12-14T10:53:11-08:00 (1797274391)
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
 * A plain object export that holds, two levels down, a module's own Proxy that a mount is added under.
 * @module api_test_instance_member_nodes.api.data2.data2
 */
export default { deep: { l2: new Proxy({ a: 1 }, {}) } };
