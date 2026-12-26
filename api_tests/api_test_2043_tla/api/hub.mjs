/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2043_tla/api/hub.mjs
 *	@Date: 2026-12-22T08:17:45-08:00 (1797956265)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T08:20:51-08:00 (1797956451)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The api file that imports `lib/util.mjs` before `plugin.mjs` does, and runs what `plugin.mjs` hands it
 * as jobs of its own: its load-time timer queues each handed function with `queueMicrotask`, so the shared-helper route
 * of the suite runs a file's top-level function as the file that runs it.
 * @module api_test_2043_tla.api.hub
 */
import "../lib/util.mjs";

globalThis.__tlaHub ??= [];

const timer = setInterval(() => {
	const handed = globalThis.__tlaHub.shift();
	if (handed) queueMicrotask(handed);
}, 1);
timer.unref?.();

/**
 * A leaf of the file, for the host to reach the file by.
 * @returns {string} A fixed answer.
 */
export const ping = () => "pong";
