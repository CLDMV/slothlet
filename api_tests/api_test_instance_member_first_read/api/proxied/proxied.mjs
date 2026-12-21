/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_first_read/api/proxied/proxied.mjs
 *	@Date: 2026-12-19T15:38:44-08:00 (1797723524)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T15:57:23-08:00 (1797724643)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module's own Proxy: the instance behind a Proxy the module made itself, self-named.
 * @module api_test_instance_member_first_read.api.proxied.proxied
 */
import { makeK } from "../../../api_test_instance_member_nodes/lib/instance.mjs";

export default new Proxy(makeK(), {});
