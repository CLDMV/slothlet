/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_registrar_owner/bus/lay/lay.mjs
 *	@Date: 2026-12-21T14:12:18-08:00 (1797891138)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T14:13:44-08:00 (1797891224)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #700 — the module's emitter with named exports beside it: the default export is an instance of the
 * class the module exports by name, so the node is a composition layer over the instance, and the emitter's methods
 * answer as the same emitter does alone in its file (#1579).
 *
 * @module api_tests/api_test_emitter_registrar_owner/bus/lay/lay
 */

import { EventEmitter } from "node:events";

/**
 * The emitter class, exported by name.
 * @public
 */
export class Lay extends EventEmitter {}

/**
 * The module's emitter.
 * @type {Lay}
 * @public
 */
const lay = new Lay();

export default lay;

/**
 * A marker the layer holds beside the default.
 * @returns {string} A marker.
 * @public
 * @example
 * kind(); // "lay"
 */
export function kind() {
	return "lay";
}
