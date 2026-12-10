/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_936_borrow/api/data/data.mjs
 *	@Date: 2026-12-09T09:20:38-08:00 (1796836838)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T17:26:14-08:00 (1796865974)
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
export const map = new Map([["a", 1]]);
export const date = new Date(0);
export const conv = {
	[Symbol.toPrimitive]() {
		return "conv";
	}
};
export const iter = {
	*[Symbol.iterator]() {
		yield 1;
		yield 2;
	}
};
export const gen = {
	*g() {
		yield 1;
		yield 2;
	}
};

const hidden = { v: 0 };
export const gen2 = {
	*objs() {
		yield hidden;
	},
	obj() {
		return hidden;
	},
	peek() {
		return hidden.v;
	}
};

// round 4: a getter of the module's returning a node it holds
export const lent = {
	get node() {
		return obj2;
	}
};
