/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_nodes/api/proxsym/proxsym.mjs
 *	@Date: 2026-12-14T04:31:16-08:00 (1797251476)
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
 * The module's own Proxy over an object that holds a symbol-keyed member beside a string-keyed one.
 * @module api_test_instance_member_nodes.api.proxsym.proxsym
 */

const target = { str: "S" };
target[Symbol.for("slothlet.test.instance-member-nodes.key")] = { s: "SECRET" };

export default new Proxy(target, {});
