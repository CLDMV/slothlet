/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_setter_write_checks/api/data/data.mjs
 *	@Date: 2026-12-11T22:19:33-08:00 (1797056373)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T14:13:02-08:00 (1797199982)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An object whose setters change this module's own state: a string-keyed one, a symbol-keyed one and one the
 * object inherits.
 * @module api_test_setter_write_checks.api.data.data
 */

let state = "untouched";

const SYMBOL = Symbol.for("slothlet.test.setter.sc");
const proto = {
	set ps(value) {
		state = value;
	}
};

export const gate = Object.create(proto, {
	cs: {
		set(value) {
			state = value;
		},
		enumerable: true,
		configurable: true
	},
	[SYMBOL]: {
		set(value) {
			state = value;
		},
		enumerable: true,
		configurable: true
	},
	plain: { value: "p", writable: true, enumerable: true, configurable: true }
});

/** Put the state back. */
export function reset() {
	state = "untouched";
}

/**
 * The state the setters changed.
 * @returns {*} The state.
 */
export function state_() {
	return state;
}
