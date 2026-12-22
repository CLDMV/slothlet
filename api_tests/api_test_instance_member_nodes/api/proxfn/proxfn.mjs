/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_nodes/api/proxfn/proxfn.mjs
 *	@Date: 2026-12-14T04:31:16-08:00 (1797251476)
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
 * The module's own Proxy over a function that holds members of its own.
 * @module api_test_instance_member_nodes.api.proxfn.proxfn
 */

const target = function () {
	return "called";
};
target.str = "S";
target.box = { s: "SECRET" };

export default new Proxy(target, {});
