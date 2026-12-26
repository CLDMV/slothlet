/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_own_member_shadow/mod/inst.mjs
 *	@Date: 2026-12-19T14:35:43-08:00 (1797719743)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T14:46:59-08:00 (1797720419)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A class instance whose accessor sits on the class prototype, and a named export that defines the same
 * member on the instance itself, raw — a write the node's store never learns of, the way a constructor or a captured
 * `this` reaches the instance.
 * @module api_tests/api_test_run_own_member_shadow/mod/inst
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

export default inst;

export function prime() {
	Object.defineProperty(inst, "late", { value: 5, writable: true, enumerable: true, configurable: true });
}
