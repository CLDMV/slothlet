/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_echo_sibling/emitters/lay/em.mjs
 *	@Date: 2026-12-19T15:48:20-08:00 (1797724100)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T16:10:39-08:00 (1797725439)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { EventEmitter } from "node:events";

// An emitter default beside a named export: the named export is a layer on the default's node.
export default new EventEmitter();
export const n = 5;
