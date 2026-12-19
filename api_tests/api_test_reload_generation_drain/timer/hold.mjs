/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_generation_drain/timer/hold.mjs
 *	@Date: 2026-12-06T22:14:28-08:00 (1796624068)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T22:18:43-08:00 (1796624323)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module whose top level starts a timer that holds its generation until it is cleared (#1041).
 */

/**
 * The timer the top level started, ended by the closer {@link own} answers. Unref'd: what holds the generation is
 * the runtime's own counting of the timer, which the reload waits on either way — the process itself must stay
 * free to exit once its caller's work is done, or the structure inspection of this fixture would hang on it.
 * @type {NodeJS.Timeout}
 */
const handle = setInterval(() => {}, 5);
handle.unref();

/**
 * The closer of the timer this file's top level started: calling it ends the generation's own holder, and the
 * generation drains once nothing else of it holds on. Taken before the reload, it is this generation's closer; a
 * reloaded build answers with its own. The closer is a plain function of this file's own, so the handle it clears
 * never crosses the api as a value.
 * @returns {Function} The closer.
 * @example
 * own()(); // the timer is cleared
 */
export function own() {
	return () => clearInterval(handle);
}
