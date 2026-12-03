/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_permission_rules_reload/guest.mjs
 *	@Date: 2026-12-02T00:00:00-07:00 (1796194800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T21:38:03-08:00 (1796276283)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

export async function ask() {
	try {
		return { ok: true, value: await self.keeper.read() };
	} catch (err) {
		return { ok: false, code: err.code ?? String(err.message).slice(0, 40) };
	}
}

export async function askOpen() {
	try {
		return { ok: true, value: await self.open.hello() };
	} catch (err) {
		return { ok: false, code: err.code ?? String(err.message).slice(0, 40) };
	}
}
