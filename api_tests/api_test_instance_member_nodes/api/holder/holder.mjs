/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_nodes/api/holder/holder.mjs
 *	@Date: 2026-12-13T22:45:00-08:00 (1797225900)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T22:45:00-08:00 (1797225900)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * An object whose `data` member holds a `Proxy` the module made itself: reading through it is a call of the node, so
 * a caller denied calls is refused the read and the listing withholds the member.
 * @module api_test_instance_member_nodes.api.holder.holder
 */
export default {
	data: {
		inner: new Proxy({ a: 1 }, {})
	}
};
