/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_key_member/api/data.mjs
 *	@Date: 2026-12-27T20:00:00-08:00 (1798430400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T20:00:00-08:00 (1798430400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Functions, classes, arrays and objects that carry members.
 * @module api_tests/api_test_run_key_member/api/data
 */

const sub = Object.assign(
	function sub() {
		return 2;
	},
	{
		n: 1,
		u: undefined,
		deep: Object.assign(
			function deep() {
				return 3;
			},
			{ n: 1 }
		)
	}
);
Object.defineProperty(sub, "top", {
	set(value) {
		this.n = value * 10;
	},
	enumerable: true,
	configurable: true
});

const other = Object.assign(
	function other() {
		return 7;
	},
	{ n: 1 }
);

/** A function carrying members. */
export const fn = Object.assign(
	function answer() {
		return 1;
	},
	{
		n: 1,
		u: undefined,
		sub,
		tagged: Object.assign(
			function tagged() {
				return 8;
			},
			{ n: 1 }
		),
		sum(a, b) {
			return a + b;
		}
	}
);
Object.defineProperty(fn, "got", { get: () => other, enumerable: true, configurable: true });

/** A function whose member holds an array. */
export const listed = Object.assign(
	function listed() {
		return 1;
	},
	{
		sub: Object.assign(
			function sub() {
				return 2;
			},
			{ list: [] }
		)
	}
);

/** A function that holds itself. */
export const own = Object.assign(
	function own() {
		return 1;
	},
	{ n: 1 }
);
own.me = own;

/** A frozen function carrying a member. */
export const still = Object.freeze(
	Object.assign(
		function still() {
			return 1;
		},
		{
			n: 1,
			sub: Object.assign(
				function sub() {
					return 2;
				},
				{ n: 1 }
			)
		}
	)
);

/** A frozen class. */
export const Still = Object.freeze(
	class Still {
		who() {
			return "still";
		}
	}
);

/** A class with a static method and a nested class. */
export const Klass = class Klass {
	static make() {
		return "made";
	}
	static Inner = class Inner {
		who() {
			return "inner";
		}
	};
};

/** An array holding an object and a function. */
export const arr = [
	1,
	{ n: 1 },
	Object.assign(
		function el() {
			return 3;
		},
		{ n: 1 }
	)
];

/** An object holding a method. */
export const box = {
	n: 1,
	u: undefined,
	go() {
		return 1;
	}
};

/**
 * Answer, so a caller can load the node before it uses it.
 * @returns {boolean} True.
 */
export function ready() {
	return true;
}
