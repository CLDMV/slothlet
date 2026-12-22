/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_nodes/api/holder/holder.mjs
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
 * An object whose `data` member holds a `Proxy` the module made itself beside a plain number: reading through the
 * `Proxy` is a call of the node, so a caller denied calls is refused the read and the listing withholds the member
 * while the plain one beside it stays listed.
 * @module api_test_instance_member_nodes.api.holder.holder
 */
export default {
	data: {
		inner: new Proxy({ a: 1 }, {}),
		plain: 1
	}
};
