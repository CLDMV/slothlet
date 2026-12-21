/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-emitter-listeners-node-route-routes-precise.test.vitest.mjs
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
 * @fileoverview #1761 — every route to an emitter's listener table, read with the `precise` caller attribution (see
 * `tests/vitests/setup/permissions-emitter-listeners-node-route-routes.mjs`).
 */
import { describeNodeRouteRoutes } from "../../setup/permissions-emitter-listeners-node-route-routes.mjs";

describeNodeRouteRoutes({ attributions: ["precise"] });
