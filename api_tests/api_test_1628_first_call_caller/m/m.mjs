/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1628_first_call_caller/m/m.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T00:00:00-08:00 (1797580800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Fixture for #1628: leaves whose call reaches the target module `t` for the first time (in lazy mode the call that
 * materializes it), from a leaf the rules can deny.
 * @module api_test_1628_first_call_caller.m
 */

/** Reaches the target through `self` at call time. */
export const l5 = async () => self.t.get();
/** Calls leaf 5 through `self`. */
export const l4 = async () => self.m.l5();
/** Opens a run and hands the rest of the chain into it. */
export const chainRun = async () => self.slothlet.context.run({}, () => self.m.l5());
/** Reaches the target through `self`, from another leaf (control). */
export const other = async () => self.t.get();
