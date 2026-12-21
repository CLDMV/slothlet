/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1705_lazy_add_refusal/mods-gated-deny/mod.mjs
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
 * The folder the paused-add rows mount under a maker's own Proxy (see maker1): its file's top level
 * awaits the gate the test holds — the add is suspended inside its own build, with everything else on
 * the instance free to run — and makes no call of its own. The denial that refuses the add comes from
 * the maker's Proxy trap, which the add's walk runs when it reads the mount path: `self` does not
 * resolve at a file's top level, so a module file cannot make the call itself.
 * @module api_test_1705_lazy_add_refusal/mods-gated-deny/mod
 */

// The test's signal that this file's top level has begun and is paused here.
globalThis.__lazyAddRefusalGateStarted?.();

await globalThis.__lazyAddRefusalGate;

/**
 * A callable leaf the mount brings onto the api.
 * @returns {string} A fixed answer.
 */
export function hello() {
	return "hello";
}
