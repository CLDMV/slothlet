/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_listeners_node_route/lib/buses.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T00:00:00-08:00 (1797667200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #700 / #1761 — the emitters the fixture's files share, outside the api folder so each may import them:
 * one per shape a module reads an emitter node through, and one shared by a layered and a plain node.
 */
import { EventEmitter } from "node:events";

/** An emitter default beside a named export. @type {EventEmitter} */
export const layAlone = new EventEmitter();
/** An emitter default alone in its file. @type {EventEmitter} */
export const plainAlone = new EventEmitter();
/** An emitter in an object default beside a named export. @type {EventEmitter} */
export const layNest = new EventEmitter();
/** An emitter in an object default alone in its file. @type {EventEmitter} */
export const plainNest = new EventEmitter();
/** An emitter a method of a class instance default beside a named export returns. @type {EventEmitter} */
export const layRet = new EventEmitter();
/** An emitter a method of a class instance default alone in its file returns. @type {EventEmitter} */
export const plainRet = new EventEmitter();
/** One emitter a layered node and a plain node both hold. @type {EventEmitter} */
export const shared = new EventEmitter();
/** An emitter whose methods the method rows call, beside a named export. @type {EventEmitter} */
export const layMethods = new EventEmitter();
/** An emitter whose methods the method rows call, alone in its file. @type {EventEmitter} */
export const plainMethods = new EventEmitter();
