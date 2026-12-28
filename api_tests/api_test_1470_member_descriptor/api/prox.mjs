/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1470_member_descriptor/api/prox.mjs
 *	@Date: 2026-12-28T06:36:24+00:00 (1798439784)
 *	@Author: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T06:36:24+00:00 (1798439784)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The `prox` module of the member-descriptor fixture: its default export is the module's own Proxy, so a definition
 * made through the node can be told from what the Proxy holds. The Proxy's target is held under a global symbol, so
 * a probe can read what the Proxy holds without a second instance of the module.
 */

/** The target the module's Proxy fronts, held so its raw shape can be probed. */
const target = {
	a: 1,
	ping() {
		return 1;
	}
};

globalThis[Symbol.for("t2482.prox")] = target;

export default new Proxy(target, {});
