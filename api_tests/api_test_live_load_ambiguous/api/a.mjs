/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_load_ambiguous/api/a.mjs
 *	@Date: 2026-12-06T17:08:01-08:00 (1796605681)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T21:18:01-08:00 (1796620681)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import * as helper from "../lib/shared.mjs";

export const ping = () => "pong";
export const fire = () => helper.fire();
export const lastRead = () => helper.lastRead();
// The helper's own bus, for the host to emit on: a fire with no leaf's code below the listener, so the helper's
// code is held to every api file importing it.
export const bus = helper.bus;
