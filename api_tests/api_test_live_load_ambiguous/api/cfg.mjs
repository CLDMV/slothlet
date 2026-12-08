/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_load_ambiguous/api/cfg.mjs
 *	@Date: 2026-12-06T17:30:35-08:00 (1796607035)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T18:01:26-08:00 (1796608886)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

import * as helper from "../lib/h2.mjs";

export const cfg = { n: 1, nested: { a: 1 } };

/**
 * What the file's own values hold now, through `self` — the run's view reads the tree the write was made in.
 * @returns {object} Their state.
 */
export const raw = () => ({ n: self.cfg.cfg.n, nested: { a: self.cfg.cfg.nested.a } });

/**
 * Fire the helper's bus, running the listener the helper registered when it loaded.
 * @returns {void}
 */
export const fire = () => helper.fire();

/**
 * What the helper's listener read when it last ran.
 * @returns {string|undefined} The read, or the code of the error it hit.
 */
export const lastRead = () => helper.lastRead();
