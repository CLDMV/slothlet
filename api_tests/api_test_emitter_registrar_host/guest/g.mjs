/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_registrar_host/guest/g.mjs
 *	@Date: 2026-12-22T08:02:02-08:00 (1797955322)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T08:09:09-08:00 (1797955749)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1588 — the module that sets the emit off, and the call that runs the host's own code: what the
 * listener the host registered answers tells who it runs for, whoever set the emit off.
 *
 * @module api_tests/api_test_emitter_registrar_host/guest/g
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * The module emits on the emitter node it reads through `self`, so the emit is one a module set off.
 * @param {string} which - The emitter node's name under `bus`.
 * @returns {void}
 * @public
 * @example
 * emit("plain"); // the bus.plain emitter's "evt" listeners run
 */
export function emit(which) {
	self.bus[which].emit("evt");
}

/**
 * The module runs code the caller handed it, so the caller's own code executes inside the module's call.
 * @param {Function} fn - The code to run.
 * @returns {*} What it returned.
 * @public
 * @example
 * callHost(() => hostApi.bus.plain.emit("evt")); // the host's emit runs inside the module's call
 */
export function callHost(fn) {
	return fn();
}
