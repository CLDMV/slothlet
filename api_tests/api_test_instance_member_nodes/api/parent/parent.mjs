/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_nodes/api/parent/parent.mjs
 *	@Date: 2026-12-14T10:08:23-08:00 (1797271703)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T20:27:57-08:00 (1797654477)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A plain object export that holds a module's own Proxy over a function beside a plain member.
 * @module api_test_instance_member_nodes.api.parent.parent
 */
export default {
	callp: new Proxy(function callp() {}, {}),
	plain: 1
};
