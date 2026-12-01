/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_host_writes_before_tree/api/writer/writer.mjs
 *	@Date: 2026-11-30T21:33:42-08:00 (1796103222)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T23:06:22-08:00 (1796108782)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that reads and writes the `data` module through its own `self`.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Load the `data` module.
 * @returns {Promise<boolean>} What it answers.
 */
export async function warm() {
	return self.data.ready();
}

/**
 * Read `data.cfg.n` through `self`.
 * @returns {Promise<number>} The value.
 */
export async function n() {
	await self.data.ready();
	return self.data.cfg.n;
}

/**
 * Set `data.cfg.n` through `self`.
 * @param {number} value - The value.
 * @returns {Promise<number>} What `self` reads back.
 */
export async function setN(value) {
	await self.data.ready();
	self.data.cfg.n = value;
	return self.data.cfg.n;
}
