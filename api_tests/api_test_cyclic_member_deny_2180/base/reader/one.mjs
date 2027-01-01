/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_cyclic_member_deny_2180/base/reader/one.mjs
 *	@Date: 2026-12-31T01:08:46-08:00 (1798708126)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-31T03:40:21-08:00 (1798717221)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

export function probe() {
	const seen = {};
	seen.keys = Object.keys(self.things.x.conn);
	try {
		const v = self.things.x.conn.self;
		seen.read = v === undefined ? "undefined" : "handed";
	} catch (error) {
		seen.read = error?.code ?? error?.name ?? "threw";
	}
	try {
		const d = Object.getOwnPropertyDescriptor(self.things.x.conn, "self");
		seen.desc = d ? "described" : "absent";
	} catch (error) {
		seen.desc = error?.code ?? error?.name ?? "threw";
	}
	try {
		const c = self.things.x.conn.count;
		seen.plain = c === undefined ? "undefined" : `handed:${c}`;
	} catch (error) {
		seen.plain = error?.code ?? error?.name ?? "threw";
	}
	return seen;
}

export function probeRef() {
	try {
		const v = self.things.x.conn.self;
		return v === undefined ? "undefined" : "handed";
	} catch (error) {
		return error?.code ?? error?.name ?? "threw";
	}
}
