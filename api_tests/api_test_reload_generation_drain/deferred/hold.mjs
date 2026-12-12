/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_generation_drain/deferred/hold.mjs
 *	@Date: 2026-12-06T23:59:01-08:00 (1796630341)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-07T01:24:13-08:00 (1796635453)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module whose top level starts a promise chain nothing awaits, whose reaction starts a timer: the
 * generation holds until the promise settles and the timer it started is cleared (#1041).
 */

/**
 * What settles the promise the top level made, held by the closer {@link own} answers.
 * @type {Function|null}
 */
let release = null;

/**
 * The timer the promise's reaction starts, ended by the closer {@link stop} answers. The timer's own callback ends it
 * and starts the next one: the holder chain a counted holder keeps alive while it runs (#1041).
 * @type {NodeJS.Timeout|null}
 */
let handle = null;

/**
 * The promise the top level made, with a reaction of its own that starts a timer: nothing awaits either, so only the
 * runtime's own counting holds the generation while they pend. Each timer the reaction starts is unref'd: what holds
 * the generation is the runtime's own counting, which the reload waits on either way — the process itself must stay
 * free to exit once its caller's work is done, or the structure inspection of this fixture would hang on the
 * re-arming chain.
 * @type {Promise<void>}
 */
const pending = new Promise((resolve) => (release = resolve));
pending.then(() => {
	handle = setInterval(() => {
		clearInterval(handle);
		handle = setInterval(() => {}, 5);
		handle.unref();
	}, 5);
	handle.unref();
});

/**
 * The closer of the promise this file's top level made: calling it settles the promise, its reaction runs, and the
 * timer it starts takes the holding over. Taken before the reload, it is this generation's closer; a reloaded build
 * answers with its own. The closer is a plain function of this file's own, so nothing of the runtime's internals
 * crosses the api as a value.
 * @returns {Function} The closer.
 * @example
 * own()(); // the promise settles
 */
export function own() {
	return () => release();
}

/**
 * The closer of the timer the promise's reaction starts: calling it ends the reaction's holder, and the generation
 * drains once nothing else of it holds on. Taken before the reload, it is this generation's closer.
 * @returns {Function} The closer.
 * @example
 * stop()(); // the reaction's timer is cleared
 */
export function stop() {
	return () => clearInterval(handle);
}
