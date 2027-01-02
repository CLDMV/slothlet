/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2043_tla/lib/arrived.mjs
 *	@Date: 2026-12-22T08:18:14-08:00 (1797956294)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:59-08:00 (1798824839)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Opens the gate `shared.mjs` waits on. `beta.mjs` imports it before `shared.mjs`, so it is evaluated in
 * the same synchronous pass that then finds `shared.mjs` still waiting: `beta.mjs` always waits on it.
 * @module api_test_2043_tla.lib.arrived
 */
import { open } from "./gate.mjs";

open();
