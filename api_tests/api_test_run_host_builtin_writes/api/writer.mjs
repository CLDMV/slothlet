/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_host_builtin_writes/api/writer.mjs
 *	@Date: 2026-12-01T07:57:21-08:00 (1796140641)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T08:22:04-08:00 (1796142124)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that writes the `data` and `tags` files' built-in values through `self`, through the member path or
 * as a brand call, and reads them back.
 * @module api_test_run_host_builtin_writes.writer
 */
import { self } from "@cldmv/slothlet/runtime";
import { DEFAULT_WRITES, readData, writeData } from "../lib/rows.mjs";

/**
 * What holds the value a write names, through `self`: the `data` node, or the api root for a file's default export.
 * @param {string} name - A `DATA_WRITES` or `DEFAULT_WRITES` key.
 * @returns {Promise<object>} The holder.
 */
async function holderOf(name) {
	if (Object.hasOwn(DEFAULT_WRITES, name)) return self;
	await self.data.state();
	return self.data;
}

/**
 * Make one write through `self` and read it back.
 * @param {string} name - A `DATA_WRITES` or `DEFAULT_WRITES` key.
 * @param {"member"|"brand"} how - How the write is made.
 * @returns {Promise<object>} The write's outcome and the reads after it.
 */
export async function write(name, how) {
	return writeData(await holderOf(name), name, how);
}

/**
 * Read one write's value back through `self`.
 * @param {string} name - A `DATA_WRITES` or `DEFAULT_WRITES` key.
 * @returns {Promise<object>} The reads.
 */
export async function read(name) {
	return readData(await holderOf(name), name);
}
