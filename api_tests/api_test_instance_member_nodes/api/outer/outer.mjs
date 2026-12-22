/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_nodes/api/outer/outer.mjs
 *	@Date: 2026-12-14T08:44:50-08:00 (1797266690)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T20:27:56-08:00 (1797654476)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A plain object export that holds a module's own Proxy as a member, whose traps count their runs.
 * @module api_test_instance_member_nodes.api.outer.outer
 */

globalThis.__outerProxyRuns = 0;

const count = () => {
	globalThis.__outerProxyRuns += 1;
};

const inner = new Proxy(
	{ str: "S", box: { s: "B" } },
	{
		get(target, prop, receiver) {
			count();
			return Reflect.get(target, prop, receiver);
		},
		has(target, prop) {
			count();
			return Reflect.has(target, prop);
		},
		ownKeys(target) {
			count();
			return Reflect.ownKeys(target);
		},
		getOwnPropertyDescriptor(target, prop) {
			count();
			return Reflect.getOwnPropertyDescriptor(target, prop);
		}
	}
);

export default { inner, plain: 1 };
