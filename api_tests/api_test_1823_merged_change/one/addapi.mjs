/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_merged_change/one/addapi.mjs
 *	@Date: 2026-12-23T22:28:30-08:00 (1798093710)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T22:28:30-08:00 (1798093710)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module with an accessor `me` on the object it exports, and functions that change that accessor.
 */

let stored = 1;

/**
 * The setters that ran.
 * @type {string[]}
 */
const log = [];

const halves = (name, factor) => ({
	get: () => stored,
	set: (value) => {
		log.push(name);
		stored = value * factor;
	},
	enumerable: true,
	configurable: true
});

const gauge = {
	seen() {
		return log.splice(0);
	},
	deleted() {
		delete gauge.me;
	},
	replaced() {
		Object.defineProperty(gauge, "me", halves("new", 7));
	},
	data() {
		Object.defineProperty(gauge, "me", { value: 7, writable: true, enumerable: true, configurable: true });
	}
};
Object.defineProperty(gauge, "me", halves("old", 3));

export default gauge;
