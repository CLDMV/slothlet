/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2093_proxy_kept_members/api/reader.mjs
 *	@Date: 2026-12-23T08:45:10-08:00 (1798044310)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T08:45:10-08:00 (1798044310)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

const at = (root, path) => path.split(".").reduce((node, key) => node[key], root);
const KEPT = new Map();

export function run(path, fn) {
	return fn(at(self, path));
}

export async function keep(path) {
	KEPT.set(path, at(self, path));
	return "kept";
}

export function kept(path, fn) {
	return fn(KEPT.get(path));
}
