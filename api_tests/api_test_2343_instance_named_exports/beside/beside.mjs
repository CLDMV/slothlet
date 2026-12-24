/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2343_instance_named_exports/beside/beside.mjs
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

// The same instance in a folder of its own name, beside a sibling file.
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
