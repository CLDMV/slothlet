/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shared_tla_ts/lib/arrived.mjs
 *	@Date: 2026-12-11T21:28:16-08:00 (1797053296)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T21:28:16-08:00 (1797053296)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Opens the gate `shared.mjs` waits on. `second.mts` imports it before `shared.mjs`, so it is evaluated
 * in the same synchronous pass that then finds `shared.mjs` still waiting: `second.mts` always waits on it.
 * @module api_test_shared_tla_ts.lib.arrived
 */
import { open } from "./gate.mjs";

open();
