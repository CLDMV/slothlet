/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_captured_node/api/writer/writer.mjs
 *	@Date: 2026-12-10T00:00:00-08:00 (1796889600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T20:11:06-08:00 (1796962266)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that reads the `data` module's object through its own `self`.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Read `rg` off the module's `data.obj2` through `self`.
 * @returns {*} What it reads.
 */
export function selfReadRg() {
	return self.data.obj2.rg;
}

/**
 * Read `a` off the module's `data.obj2` through `self`.
 * @returns {*} What it reads.
 */
export function selfReadA() {
	return self.data.obj2.a;
}
