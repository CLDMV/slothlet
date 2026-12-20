/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_lazy_add_refusal/mods-gated/mod.mjs
 *	@Date: 2026-12-19T19:32:58-08:00 (1797737578)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T03:31:29-08:00 (1797766289)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The folder a module of the #1705 gate row mounts from its own code: its file's top level awaits the gate the
 * test holds, so the add pauses inside its own build until the test lets it go, with the add in flight and
 * everything else on the instance free to run.
 * @module api_test_1705_lazy_add_refusal/mods-gated/mod
 */

// The test's signal that this file's top level has begun and is paused here: the test waits for it
// instead of counting engine turns to know the add is suspended inside its own build (#1724 r3).
globalThis.__lazyAddRefusalGateStarted?.();

await globalThis.__lazyAddRefusalGate;

/**
 * A callable leaf the mount brings onto the api.
 * @returns {string} A fixed answer.
 */
export function hello() {
	return "hello";
}
