/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1647_subfolder_module_await/api/probe.mjs
 *	@Date: 2026-12-18T18:45:47-08:00 (1797648347)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T19:50:32-08:00 (1797652232)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";
export async function deepOnly() {
	const d = await self.o.deep;
	return d?.gamma;
}
export async function readVia(view) {
	const d = await view.o.deep;
	return d?.gamma;
}
export async function topFolder() {
	const s = await self.shapes;
	return Object.keys(s ?? {});
}
