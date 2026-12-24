/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_registrant/api/bus/over/over.mjs
 *	@Date: 2026-12-24T04:34:37-08:00 (1798115677)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T04:34:44-08:00 (1798115684)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1588 — an emitter whose class overrides the inherited `on`: the override is the module's own code, not
 * one of Node's registering methods.
 *
 * @module api_tests/api_test_emitter_registrant/bus/over/over
 */

import { EventEmitter } from "node:events";

/** An emitter with an `on` of its own. */
class Over extends EventEmitter {
	/**
	 * Register through the inherited method, as the module.
	 * @param {string} event - The event.
	 * @param {Function} listener - The listener.
	 * @returns {this} The emitter.
	 * @example
	 * over.on("evt", listener);
	 */
	on(event, listener) {
		return super.on(event, listener);
	}
}

export default new Over();
