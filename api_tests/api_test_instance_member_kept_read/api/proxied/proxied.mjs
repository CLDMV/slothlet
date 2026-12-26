/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_kept_read/api/proxied/proxied.mjs
 *	@Date: 2026-12-21T03:10:48-08:00 (1797851448)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T14:42:59-08:00 (1797979379)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The module's own Proxy: the same kind of instance behind a Proxy the module made itself.
 * @module api_test_instance_member_kept_read.api.proxied.proxied
 */
import { makeHolder } from "../../lib/holder.mjs";

export default new Proxy(makeHolder(), {});
