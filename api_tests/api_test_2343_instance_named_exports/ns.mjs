/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2343_instance_named_exports/ns.mjs
 *	@Date: 2026-12-23T11:00:00-08:00 (1798052400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T11:00:00-08:00 (1798052400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

// A class instance default beside a named export (#2343).
class C {
	constructor() {
		this.v = "SECRET";
		this._key = "K";
		this.box = { pw: "P" };
		this.fn = () => 1;
		this.fn.extra = "E";
		this.fn.data = { pw: "F" };
	}
	read() {
		return this.v;
	}
	_sum(by) {
		return by + 1;
	}
	ownKeys() {
		return Reflect.ownKeys(this);
	}
}

export default new C();

export function extra() {
	return 1;
}

export const _limit = 3;
