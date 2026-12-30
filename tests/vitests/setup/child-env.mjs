/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/child-env.mjs
 *	@Date: 2026-12-29T13:34:49-08:00 (1798580089)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T14:05:58-08:00 (1798581958)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A child-process environment with the test runner's own variables stripped.
 * @module tests/vitests/setup/child-env
 */

/**
 * A copy of the environment without the runner's variables, for a clean child process.
 * @returns {object} The environment to pass to a spawned child.
 */
export function childEnv() {
	const env = { ...process.env };
	for (const key of Object.keys(env)) if (key.startsWith("VITEST") || key === "TINYPOOL_WORKER_ID") delete env[key];
	return env;
}

/**
 * Build a suite's native restorer over its saved native Date and constructor.
 * @param {Function} nativeDate - The saved native Date.
 * @param {Function} nativeConstructor - The saved native Date constructor.
 * @returns {() => void} The restorer.
 */
export function makeNativeRestorer(nativeDate, nativeConstructor) {
	return function restoreNatives() {
		globalThis.Date = nativeDate;
		nativeDate.prototype.constructor = nativeConstructor;
	};
}
