/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_host_builtin_front/api/writer.mjs
 *	@Date: 2026-12-01T11:21:40-08:00 (1796152900)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T11:25:30-08:00 (1796153130)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that makes the suite's writes through `self` and reads them back.
 * @module api_tests/api_test_run_host_builtin_front/api/writer
 */

import { self } from "@cldmv/slothlet/runtime";
import { DEFAULT_WRITES } from "../../api_test_run_host_builtin_writes/lib/rows.mjs";
import { readAny, writeAny } from "../lib/elements.mjs";

/**
 * What a write is made on through `self`: the api root for the default export, else the `data` file's node.
 * @param {string} name - A write's name.
 * @returns {Promise<object>} The holder.
 */
async function holderOf(name) {
	if (Object.hasOwn(DEFAULT_WRITES, name)) return self;
	await self.data.state();
	return self.data;
}

/**
 * Make a write through `self`.
 * @param {string} name - A write's name.
 * @param {"member"|"brand"|"element"} how - How.
 * @returns {Promise<object>} What it answered and read back.
 */
export async function write(name, how) {
	return writeAny(await holderOf(name), name, how);
}

/**
 * Read a write's target back through `self`.
 * @param {string} name - A write's name.
 * @returns {Promise<object>} The reads.
 */
export async function read(name) {
	return readAny(await holderOf(name), name);
}
