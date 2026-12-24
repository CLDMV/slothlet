/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2343_detached_method/relay.mjs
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

// A second module: it calls what another module takes off a node, and calls a function it is handed.
import { self } from "@cldmv/slothlet/runtime";

export function detach(node) {
	return self.user.detach(node);
}

export function run(fn) {
	return fn();
}
