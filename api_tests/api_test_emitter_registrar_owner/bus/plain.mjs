/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_registrar_owner/bus/plain.mjs
 *	@Date: 2026-12-21T14:12:15-08:00 (1797891135)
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
 * @fileoverview #700 — the module's emitter, alone in its file: a plain `EventEmitter` whose default export is the
 * emitter and nothing else stands beside it, so the node is the emitter's own and not a composition layer.
 *
 * @module api_tests/api_test_emitter_registrar_owner/bus/plain
 */

import { EventEmitter } from "node:events";

/**
 * The module's emitter.
 * @type {EventEmitter}
 * @public
 */
const em = new EventEmitter();

export default em;
