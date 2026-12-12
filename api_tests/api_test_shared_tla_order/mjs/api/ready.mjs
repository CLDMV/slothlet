/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shared_tla_order/mjs/api/ready.mjs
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
 * @fileoverview The api file loaded between `first.mjs` and the importing file. In the late order its load lasts until
 * the shared module finished, so the importing file finds nothing left to wait for.
 * @module api_test_shared_tla_order.mjs.api.ready
 */
import { early, order } from "../../lib/order.mjs";

if (!early) await import("../../lib/shared.mjs");

/**
 * The order the fixture's files were evaluated in.
 * @returns {string[]} What was evaluated, first to last.
 * @example
 * evaluated(); // ["importer reached", "shared finished", "importer evaluated"]
 */
export const evaluated = () => [...order];
