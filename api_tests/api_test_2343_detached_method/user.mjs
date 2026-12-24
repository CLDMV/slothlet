/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2343_detached_method/user.mjs
 *	@Date: 2026-12-23T12:00:00-08:00 (1798056000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T12:00:00-08:00 (1798056000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

// Modules that take a method off an instance node and call it.
import { self } from "@cldmv/slothlet/runtime";

export function detach(node) {
	const { add } = self[node];
	return add();
}

export function mapped(node) {
	return [1].map(self[node].add);
}

export function plain(node) {
	const { one, arrow } = self[node];
	return `${one()}|${arrow()}`;
}

export function handOver(node) {
	return self.relay.run(self[node].add);
}
