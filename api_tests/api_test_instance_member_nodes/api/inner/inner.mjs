/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_nodes/api/inner/inner.mjs
 *	@Date: 2026-12-13T16:12:25-08:00 (1797207145)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T20:27:55-08:00 (1797654475)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module's own Proxy over a plain object, self-named: reading a member of it is a call of the node, so a caller
 * denied calls is refused the read.
 * @module api_test_instance_member_nodes.api.inner.inner
 */
export default new Proxy({ a: 1 }, {});
