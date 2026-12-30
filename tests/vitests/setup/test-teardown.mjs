/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/test-teardown.mjs
 *	@Date: 2026-12-29T13:30:39-08:00 (1798579839)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:50:14-08:00 (1798581014)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Shared test-teardown helpers: the per-file hook blocks every suite repeated.
 *
 * @description
 * The suite files each carried their own `afterEach`/`afterAll` shutdown and scratch-directory
 * cleanup, in half a dozen spellings of the same two behaviors. These helpers are those behaviors,
 * once. They replace a hook body's statements one for one — the same await, the same flags, the same
 * order — so a suite's hooks read `api = await shutdownTestApi(api)` and `rmTree(root)` where they
 * used to inline the calls. Blocks that do anything more (settle sleeps, swallowed errors, several
 * paths, drained lists, async `rm`) stay written out.
 */

import { rmSync } from "fs";

/**
 * Shut a test's instance down, and hand back null for the hook's reassignment.
 * @param {object|null|undefined} api - The instance the file holds, or null/undefined when nothing was opened.
 * @returns {Promise<null>} null, for `api = await shutdownTestApi(api)`.
 *
 * @description
 * The api's root `shutdown` and `slothlet.shutdown` are the same lifecycle function — the builder
 * attaches one createShutdownFunction() result to both names — so every spelling the files used
 * (`if (api) await api.shutdown()`, `await api?.shutdown?.()`, the `slothlet.shutdown` forms, the
 * existence-guarded ones) awaits the same call on the same instance: `shutdown` is a builtin on
 * every instance, so the guards never split on a reachable input. A hook that awaits this with
 * nothing opened awaits nothing.
 */
export async function shutdownTestApi(api) {
	await api?.shutdown?.();
	return null;
}

/**
 * Remove a test's scratch path, the way the files' teardown hooks did.
 * @param {string|null|undefined} path - The directory or file to remove, or null/undefined when nothing was created.
 * @returns {void}
 *
 * @description
 * One path, `{ recursive: true, force: true }` — the flags every hand-written removal repeated.
 * Nothing is removed when the path is null or undefined, so a hook's `if (root)` guard moves inside
 * and the call reads the same either way.
 */
export function rmTree(path) {
	if (path === null || path === undefined) return;
	rmSync(path, { recursive: true, force: true });
}
