/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_namespace_read_only_late/api/slow.mjs
 *	@Date: 2026-12-12T15:47:21-08:00 (1797119241)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T15:47:21-08:00 (1797119241)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A late module file that is still loading for a moment and makes changes to `self.slothlet` while it does.
 * The outcomes are exported so the test can read them once the file is loaded.
 */
import { self } from "@cldmv/slothlet/runtime";
import { changeAll } from "../../api_test_namespace_read_only/lib/ops.mjs";

await new Promise((resolve) => setTimeout(resolve, 60));

/** The outcomes of every change made to `self.slothlet.permissions.planted` while this file loaded. */
export const loadOutcomes = changeAll(self.slothlet, ["permissions"], "planted");

/** The outcomes of every change made to the existing `self.slothlet.pin` while this file loaded. */
export const loadOutcomesExisting = changeAll(self.slothlet, [], "pin");

/**
 * Whether this file loaded.
 * @returns {boolean} Always true.
 * @example
 * loaded();
 */
export function loaded() {
	return true;
}
