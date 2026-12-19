/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_nodes/api/px/px.mjs
 *	@Date: 2026-12-14T10:08:23-08:00 (1797271703)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T20:27:58-08:00 (1797654478)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A module's own Proxy as the default export, with a named export beside it.
 * @module api_test_instance_member_nodes.api.px.px
 */
export default new Proxy({ a: 1, o: { b: 2 } }, {});

export const meta = { m: 1 };
