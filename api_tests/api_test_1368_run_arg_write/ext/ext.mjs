/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1368_run_arg_write/ext/ext.mjs
 *	@Date: 2026-12-27T13:26:17-08:00 (1798406777)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T15:48:16-08:00 (1798415296)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module mounted beside the base one: it does not own the data module's values.
 * @module api_test_1368_run_arg_write.ext
 */

import { self } from "@cldmv/slothlet/runtime";

export async function readRow() {
	return self.data.rows[0].x;
}

export async function writeRow(v) {
	self.data.rows[0].x = v;
}

export async function readKept() {
	return (await self.data.getKept()).x;
}

export async function writeKept(v) {
	(await self.data.getKept()).x = v;
}

export function take(o, v) {
	o.x = v;
	return o.x;
}

export async function readFirst() {
	return (await self.data.first()).x;
}

export async function writeFirst(v) {
	(await self.data.first()).x = v;
}
