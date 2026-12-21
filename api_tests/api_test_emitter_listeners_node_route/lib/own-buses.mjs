/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_listeners_node_route/lib/own-buses.mjs
 *	@Date: 2026-12-21T00:00:00-08:00 (1797840000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T03:04:37-08:00 (1797851077)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1761 — an emitter of the reading module's own, outside the api folder so the module's code reaches it
 * raw: one for a node with no layer and one for a node with a named export beside it. The registrar's `register` never
 * touches these, so what they hold is only what the reading module's code put there.
 */
import { EventEmitter } from "node:events";

/** An emitter the reading module reaches raw, as a node with no layer. @type {EventEmitter} */
export const ownPlain = new EventEmitter();
/** An emitter the reading module reaches raw, as a node with a named export beside it. @type {EventEmitter} */
export const ownLay = new EventEmitter();
