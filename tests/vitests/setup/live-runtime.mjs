/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/live-runtime.mjs
 *	@Date: 2026-12-29T13:49:59-08:00 (1798580999)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:07-08:00 (1798825387)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Shared live-runtime state resets the runtime suites re-declared per file.
 * @module tests/vitests/setup/live-runtime
 */

import { liveRuntime } from "#factories/context";

/**
 * Clear the live runtime's instance registry and current instance, for tests that seed it themselves.
 * @returns {void}
 */
export function resetLiveRuntimeState() {
	liveRuntime.instances.clear();
	liveRuntime.currentInstanceID = null;
}
