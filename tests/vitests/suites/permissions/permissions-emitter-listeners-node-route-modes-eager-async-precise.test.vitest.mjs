/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-emitter-listeners-node-route-modes-eager-async-precise.test.vitest.mjs
 *	@Date: 2026-12-21T00:00:00-08:00 (1797840000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T00:00:00-08:00 (1797840000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An emitter node's listener table changed by a module, under every mode (#1761): eager mode, the async runtime, the precise attribution.
 *
 * @description
 * The cases and assertions live in `tests/vitests/setup/permissions-emitter-listeners-node-route-modes.mjs`.
 * @module tests/vitests/suites/permissions/permissions-emitter-listeners-node-route-modes-eager-async-precise.test.vitest.mjs
 */

import { describeNodeRouteModes } from "../../setup/permissions-emitter-listeners-node-route-modes.mjs";

describeNodeRouteModes({ modes: ["eager"], runtimes: ["async"], attributions: ["precise"] });
