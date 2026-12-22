/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_registrar_host/bus/plain.mjs
 *	@Date: 2026-12-22T03:42:31-08:00 (1797939751)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T03:42:31-08:00 (1797939751)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1588 — the module's emitter, alone in its file: a plain `EventEmitter` whose default export is the
 * emitter and nothing else stands beside it, so the node is the emitter's own and not a composition layer.
 *
 * @module api_tests/api_test_emitter_registrar_host/bus/plain
 */

import { EventEmitter } from "node:events";

/**
 * The module's emitter.
 * @type {EventEmitter}
 * @public
 */
const em = new EventEmitter();

export default em;
