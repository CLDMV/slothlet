/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2043_tla/api/vault.mjs
 *	@Date: 2026-12-22T08:18:03-08:00 (1797956283)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T08:20:52-08:00 (1797956452)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A leaf whose read the timers, continuations, async functions and handed-over jobs the other files start
 * are held to, and whose caller record tells which module a job's read names.
 * @module api_test_2043_tla.api.vault
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * What the vault holds.
 * @returns {string} A fixed answer.
 */
export const get = () => "SECRET";

/**
 * The caller the read's flow names.
 * @returns {string|null} The caller's path, or null when there is none.
 */
export const who = () => self.slothlet.metadata.caller()?.path ?? null;
