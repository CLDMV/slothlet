/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_generation_drain/listener/hold.mjs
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
 * @fileoverview A module whose top level adds a listener that holds its generation until it is removed (#1041).
 */
import { EventEmitter } from "node:events";

/**
 * The emitter the top level listens on.
 * @type {EventEmitter}
 */
const emitter = new EventEmitter();

/**
 * The listener the top level added, ended by the closer {@link own} answers.
 * @type {Function}
 */
const listener = () => {};

emitter.on("tick", listener);

/**
 * The closer of the listener this file's top level added: calling it ends the generation's own holder, and the
 * generation drains once nothing else of it holds on. Taken before the reload, it is this generation's closer; a
 * reloaded build answers with its own. The closer is a plain function of this file's own, so the emitter it removes
 * from never crosses the api as a value.
 * @returns {Function} The closer.
 * @example
 * own()(); // the listener is removed
 */
export function own() {
	return () => emitter.off("tick", listener);
}
