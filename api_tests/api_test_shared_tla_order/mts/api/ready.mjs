/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shared_tla_order/mts/api/ready.mjs
 *	@Date: 2026-12-11T22:20:00-08:00 (1797056400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:40:33-08:00 (1798825233)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The api file loaded between `first.mjs` and the importing file. In the late order its load lasts until
 * the shared module finished, so the importing file finds nothing left to wait for.
 * @module api_test_shared_tla_order.mts.api.ready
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
