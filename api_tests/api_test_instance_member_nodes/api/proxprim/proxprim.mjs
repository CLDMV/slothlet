/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_nodes/api/proxprim/proxprim.mjs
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
 * The module's own Proxy over an object whose conversion and iteration are its own symbol methods.
 * @module api_test_instance_member_nodes.api.proxprim.proxprim
 */

const target = {
	[Symbol.toPrimitive](hint) {
		return hint === "number" ? 42 : "prim";
	},
	*[Symbol.iterator]() {
		yield 1;
		yield 2;
	}
};

export default new Proxy(target, {});
