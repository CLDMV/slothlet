/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1470_member_descriptor/api/shop.mjs
 *	@Date: 2026-12-27T00:00:00+00:00 (1798329600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-26T19:46:59-08:00 (1798343219)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The `shop` module of the member-descriptor fixture: its default export is an object holding one accessor,
 * `total`, whose getter and setter run the module's own counter, so a probe can tell whether the halves ran
 * and what they read and wrote.
 */

/** The counter the accessor's halves read and write. */
let t = 7;

/** The value the later accessor's setter writes. */
let late = 0;

/** The value the fixed accessor's setter writes. */
let fixed = 0;

/** The object the module exports, held so its own code can define on it after boot. */
const body = {
	get total() {
		return t;
	},
	set total(value) {
		t = value;
	},
	/** Define a second accessor on the module's own object, after boot (the owner's own later definition). */
	addLater() {
		Object.defineProperty(body, "late", {
			get() {
				return "L" + String(late);
			},
			set(value) {
				late = value;
			},
			enumerable: true,
			configurable: true
		});
		return "added";
	},
	/** The source of the module's own getter, so a description's half can be told from it. */
	rawSource() {
		return String(Object.getOwnPropertyDescriptor(body, "total").get);
	}
};

/** The fixed accessor is held non-configurable: its description can never be left out, so its halves decide at their call. */
Object.defineProperty(body, "fixed", {
	get() {
		return "F" + String(fixed);
	},
	set(value) {
		fixed = value;
	},
	enumerable: true,
	configurable: false
});

export default body;
