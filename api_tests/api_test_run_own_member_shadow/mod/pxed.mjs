/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_own_member_shadow/mod/pxed.mjs
 *	@Date: 2026-12-19T15:45:31-08:00 (1797723931)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T15:53:48-08:00 (1797724428)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A userland Proxy over a class instance as the module's exported value, and a named export that defines
 * the same member on the target, raw — the store never learns of it. The plain read answers what the exported value
 * itself answers, for the node's answer to be held against.
 * @module api_tests/api_test_run_own_member_shadow/mod/pxed
 */

class Holder {
	store = 1;
	get late() {
		return this.store;
	}
	set late(value) {
		this.store = value;
	}
}

const inst = new Holder();

const proxy = new Proxy(inst, {});

export default proxy;

export function prime() {
	Object.defineProperty(inst, "late", { value: 5, writable: true, enumerable: true, configurable: true });
}

export function plain() {
	return proxy.late;
}
