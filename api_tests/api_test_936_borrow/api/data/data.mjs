/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_936_borrow/api/data/data.mjs
 *	@Date: 2026-12-09T09:20:38-08:00 (1796836838)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T09:31:45-08:00 (1796837505)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

export const cfg = { n: 1 };
export const obj = {
	x: 0,
	method() {
		return this.x;
	},
	bump() {
		this.x = 5;
		return this.x;
	},
	freezeSelf() {
		Object.freeze(this);
		return Object.isFrozen(this);
	}
};
export const obj2 = { a: 1 };
export const list = [1, 2, 3];
