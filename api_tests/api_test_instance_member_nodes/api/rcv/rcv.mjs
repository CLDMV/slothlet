/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_nodes/api/rcv/rcv.mjs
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
 * An object export with a getter that reads a field of its receiver.
 * @module api_test_instance_member_nodes.api.rcv.rcv
 */
export default {
	x: 1,
	get g() {
		return this.x;
	}
};
