/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shared_tla_order/lib/order.mjs
 *	@Date: 2026-12-11T22:20:00-08:00 (1797056400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T05:44:04-08:00 (1797083044)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Which order the fixture builds in, what makes it so, and what happened. Evaluated once per instance.
 *
 * - `"early"`: the importing file is reached while `shared.mjs` is still waiting, and has to wait for it.
 * - `"late"`: `shared.mjs` has finished before the importing file is loaded.
 *
 * The host names the order in `globalThis.sharedTlaOrder` before it builds.
 * @module api_test_shared_tla_order.lib.order
 */

/**
 * Whether this build is the early order.
 * @type {boolean}
 */
export const early = globalThis.sharedTlaOrder === "early";

/**
 * What was evaluated, first to last.
 * @type {string[]}
 */
export const order = [];

let settle;

/**
 * Settled by {@link open}; what `shared.mjs` waits on in the early order.
 * @type {Promise<void>}
 */
export const gate = new Promise((resolve) => (settle = resolve));

/**
 * Let what waits on the gate go on.
 * @returns {void}
 * @example
 * open();
 */
export const open = () => settle();
