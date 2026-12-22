/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_nodes/api/frz/frz.mjs
 *	@Date: 2026-12-14T10:08:23-08:00 (1797271703)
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
 * A frozen object export that holds a field and a module's own Proxy.
 * @module api_test_instance_member_nodes.api.frz.frz
 */
export default Object.freeze({ s: 1, o: new Proxy({ t: 2 }, {}) });
