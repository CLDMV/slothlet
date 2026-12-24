/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2343_instance_caller/user.mjs
 *	@Date: 2026-12-23T00:00:00-08:00 (1798012800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T17:18:07-08:00 (1798075087)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

// A module that calls the instances' methods.
import { self } from "@cldmv/slothlet/runtime";

export function use(node, method) {
	return self[node][method]();
}

export function useTools(node) {
	return self[node].tools.ask();
}

export function echo(name) {
	const node = self.nest[name];
	const method = node.itself;
	return { called: node.itself() === node, applied: method.call(node) === node, kept: node.itself().kept() };
}
