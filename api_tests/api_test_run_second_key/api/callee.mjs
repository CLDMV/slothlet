/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_second_key/api/callee.mjs
 *	@Date: 2026-12-27T15:33:05-08:00 (1798414385)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T15:33:05-08:00 (1798414385)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that changes and reads what the run holds under a key, through `self`, as the rules allow it.

/**
 * @fileoverview Functions, a class and objects with methods, for calls made through a second key.
 * @module api_tests/api_test_run_second_key/api/callee
 */

/**
 * A function carrying a function.
 */
export const fn = Object.assign(
	function answer() {
		return 1;
	},
	{
		sub: Object.assign(
			function sub() {
				return 2;
			},
			{
				deep() {
					return 3;
				}
			}
		),
		obj: {
			go() {
				return 4;
			}
		}
	}
);

/**
 * A class.
 */
export const Klass = class Klass {
	/**
	 * Answer for the class.
	 * @returns {string} The answer.
	 */
	static make() {
		return "made";
	}
	/**
	 * Name the instance.
	 * @returns {string} The name.
	 */
	who() {
		return "klass";
	}
};

/**
 * A plain object with a method and a getter.
 */
export const plain = {
	hello() {
		return "hello";
	},
	get got() {
		return "got";
	}
};

/**
 * An instance of a class.
 */
export const instance = new Klass();

/**
 * Answer, so a caller can load the node before it uses it.
 * @returns {boolean} True.
 */
export function ready() {
	return true;
}
