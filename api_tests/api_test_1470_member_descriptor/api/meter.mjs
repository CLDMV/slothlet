/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1470_member_descriptor/api/meter.mjs
 *	@Date: 2026-12-28T06:36:24+00:00 (1798439784)
 *	@Author: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T17:05:10-08:00 (1798851910)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The `meter` module of the member-descriptor fixture: its accessor `v` reads and writes `this.x`, so where a copy of it
 * writes tells which node it ran on. `label` and `same` work with what `this` holds.
 */

export default {
	x: 4,
	on: true,
	get lit() {
		return this.on;
	},
	get first() {
		return this.a;
	},
	get label() {
		return this.on ? "on" : "off";
	},
	get same() {
		return this.x === 100;
	},
	get v() {
		return this.x;
	},
	set v(value) {
		this.x = value;
	}
};
