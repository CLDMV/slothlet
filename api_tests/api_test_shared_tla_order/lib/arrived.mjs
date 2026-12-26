/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shared_tla_order/lib/arrived.mjs
 *	@Date: 2026-12-11T22:20:00-08:00 (1797056400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T05:44:04-08:00 (1797083044)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Imported ahead of `shared.mjs` by the importing file, so it is evaluated when that file is reached, in
 * the same synchronous pass that then finds `shared.mjs` waiting (early) or finished (late).
 * @module api_test_shared_tla_order.lib.arrived
 */
import { open, order } from "./order.mjs";

order.push("importer reached");
open();
