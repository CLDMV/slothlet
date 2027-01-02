/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2043_tla/lib/bus.mjs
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
 * @fileoverview The emitter `alpha.mjs` and `beta.mjs` each register a listener on at their top level, and `sup.mjs`
 * fires from one of its timer's jobs.
 * @module api_test_2043_tla.lib.bus
 */
import { EventEmitter } from "node:events";

export const bus = new EventEmitter();

globalThis.__tlaHeard = {};
