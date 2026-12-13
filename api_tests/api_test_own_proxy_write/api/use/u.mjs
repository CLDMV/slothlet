/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_own_proxy_write/api/use/u.mjs
 *	@Date: 2026-12-12T22:31:33-0800
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T22:31:33-0800
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";
const at = (p) => p.split(".").reduce((o, k) => o[k], self);
export const load = () => 1;
export const set = (p, k, v) => { at(p)[k] = v; return [at(p)[k], at(p).v]; };
export const read = (p, k) => at(p)[k];
export const add = (dir) => self.slothlet.api.add("later", dir);
