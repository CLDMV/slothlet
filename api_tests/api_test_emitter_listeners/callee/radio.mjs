/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_listeners/callee/radio.mjs
 *	@Date: 2026-12-05T00:00:00-08:00 (1796457600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T03:41:12-08:00 (1796557272)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #700 — the module's emitter node, a plain `EventEmitter`, with the listeners its own code registers,
 * each marking its run on `globalThis.__s700ListenerRuns`.
 *
 * @module api_tests/api_test_emitter_listeners/callee/radio
 */

import { EventEmitter } from "node:events";

/**
 * The module's emitter.
 * @type {EventEmitter}
 * @public
 */
const radio = new EventEmitter();

export default radio;

/**
 * Register this module's own listeners on its emitter: one through `on`, one through `once`.
 * @returns {string} What was registered.
 * @public
 * @example
 * register(); // "registered"
 */
export function register() {
	radio.on("evt", function secretListener() {
		globalThis.__s700ListenerRuns = (globalThis.__s700ListenerRuns ?? 0) + 1;
		return "secret";
	});
	radio.once("once", function secretOnceListener() {
		globalThis.__s700ListenerRuns = (globalThis.__s700ListenerRuns ?? 0) + 1;
		return "secret-once";
	});
	return "registered";
}

/**
 * A listener of the module's own that it registers and hands another module: its code is this module's whoever
 * registers it again (#700).
 * @returns {string} A marker.
 * @public
 * @example
 * sharedListener(); // "shared"
 */
export function sharedListener() {
	globalThis.__s700SharedRuns = (globalThis.__s700SharedRuns ?? 0) + 1;
	return "shared";
}

/**
 * Register the shared listener on this module's emitter and hand it to another module, as a module hands a function
 * of its own on without going through slothlet: through a shared global.
 * @returns {string} What was done.
 * @public
 * @example
 * share(); // "shared"
 */
export function share() {
	radio.on("evt", sharedListener);
	globalThis.__s700SharedListener = sharedListener;
	return "shared";
}
