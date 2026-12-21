/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_lazy_add_refusal/mods-pair/plain.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T17:44:52-08:00 (1797817492)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The folder the shared-window rows mount as a plain add: its file's top level awaits the second gate
 * the test holds, so the add is suspended inside its own build next to the refused shape's, and makes no
 * call of its own.
 * @module api_test_1705_lazy_add_refusal/mods-pair/plain
 */

// The test's signal that this file's top level has begun and is paused here.
globalThis.__pairStartedB?.();

await globalThis.__pairGateB;

/**
 * A callable leaf the mount brings onto the api.
 * @returns {string} A fixed answer.
 */
export function hello() {
	return "hello";
}
