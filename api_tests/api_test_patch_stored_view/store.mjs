/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_patch_stored_view/store.mjs
 *	@Date: 2026-12-09T04:16:45-08:00 (1796818605)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T12:40:26-08:00 (1796848826)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Store a function view of the api on `globalThis`, where it stays after the instance shuts down.
 * @returns {void}
 */
export function functionView() {
	globalThis.keep = self.math.add;
}

/**
 * Store a view of a node of the api on `globalThis`. The node is loaded first, so the view is of the
 * loaded form — an object in either mode (a lazy node that has not loaded reads as a function).
 * @returns {Promise<void>}
 */
export async function objectView() {
	await self.math;
	globalThis.keep = self.math;
}

/**
 * Store the framework views a module reads off `self` on `globalThis`: a member of the `slothlet`
 * namespace, the `shutdown` member, and a member of an event namespace. Each view refuses an ended
 * instance, so a later load's scan must not read through them (#1250).
 * @param {string} [slot] - Suffix for the `globalThis` keys, so a call inside a `run()` stores its
 *   own set beside the one a call outside stored.
 * @returns {void}
 */
export function frameworkViews(slot = "") {
	globalThis[`keep${slot}`] = self.slothlet.api.add;
	globalThis[`keep2${slot}`] = self.shutdown;
	globalThis[`keep3${slot}`] = self.slothlet.event.on;
}
