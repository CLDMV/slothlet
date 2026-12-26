/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_listeners/callee/hub/hub.mjs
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
 * @fileoverview #700 — an emitter whose module exports its class by name as well as the instance, so the node is a
 * composition layer over the instance, with a listener the module's own code registers.
 *
 * @module api_tests/api_test_emitter_listeners/callee/hub/hub
 */

import { EventEmitter } from "node:events";

/**
 * The emitter class, exported by name.
 * @public
 */
export class Hub extends EventEmitter {
	/**
	 * A marker method.
	 * @returns {string} A marker.
	 */
	kind() {
		return "hub";
	}
}

/**
 * The module's emitter.
 * @type {Hub}
 * @public
 */
const hub = new Hub();

export default hub;

/**
 * Register this module's own listener on its emitter.
 * @returns {string} What was registered.
 * @public
 * @example
 * registerHub(); // "registered"
 */
export function registerHub() {
	hub.on("evt", function secretHubListener() {
		globalThis.__s700ListenerRuns = (globalThis.__s700ListenerRuns ?? 0) + 1;
		return "secret-hub";
	});
	return "registered";
}

/**
 * Register on this module's emitter the listener another module handed over, as the module it was handed to would:
 * the table entry is this module's registration of the handing module's code (#700).
 * @returns {string} What was registered.
 * @public
 * @example
 * registerShared(); // "registered"
 */
export function registerShared() {
	hub.on("evt", globalThis.__s700SharedListener);
	return "registered";
}
