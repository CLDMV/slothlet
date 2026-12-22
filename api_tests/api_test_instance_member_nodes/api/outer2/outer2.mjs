/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_instance_member_nodes/api/outer2/outer2.mjs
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
 * A plain object export that holds, beside plain members, a module's own Proxy and a Proxy over a frozen target, whose traps
 * count their runs.
 * @module api_test_instance_member_nodes.api.outer2.outer2
 */

globalThis.__outer2ProxyRuns = 0;

const traps = {
	get(target, prop, receiver) {
		globalThis.__outer2ProxyRuns += 1;
		return Reflect.get(target, prop, receiver);
	},
	has(target, prop) {
		globalThis.__outer2ProxyRuns += 1;
		return Reflect.has(target, prop);
	},
	ownKeys(target) {
		globalThis.__outer2ProxyRuns += 1;
		return Reflect.ownKeys(target);
	},
	getOwnPropertyDescriptor(target, prop) {
		globalThis.__outer2ProxyRuns += 1;
		return Reflect.getOwnPropertyDescriptor(target, prop);
	}
};

const inner = new Proxy({ str: "S" }, traps);
const frozen = new Proxy(Object.freeze({ s: 1 }), traps);

export default { inner, frozen, plainObj: { a: 1 }, plain: 1 };
