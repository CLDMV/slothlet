/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1470_member_descriptor/api/shop.mjs
 *	@Date: 2026-12-27T00:00:00+00:00 (1798329600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T07:10:06+00:00 (1798441806)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * The `shop` module of the member-descriptor fixture: its default export is an object holding one accessor,
 * `total`, whose getter and setter run the module's own counter, so a probe can tell whether the halves ran
 * and what they read and wrote. The raw object is held under a global symbol, so a probe can read what the
 * module's own object holds without a second instance of the module.
 */

import { self } from "@cldmv/slothlet/runtime";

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
	},
	/** Take the accessor's own description, as this module's take. @returns {object} The description the node hands this module. */
	ownDescriptor() {
		return Object.getOwnPropertyDescriptor(self.shop, "total");
	},
	/** Define the given descriptor back on the node, as this module's write. @param {object} descriptor - The descriptor to define. @returns {string} Whether it was taken. */
	giveBack(descriptor) {
		return Object.defineProperty(self.shop, "total", descriptor) ? "defined" : "refused";
	},
	/** Define the accessor's own description back on the module's own object, at the same key. @returns {string} Whether it was taken. */
	takeBack() {
		return Object.defineProperty(body, "total", Object.getOwnPropertyDescriptor(self.shop, "total")) ? "defined" : "refused";
	},
	/** Define the accessor's own description back non-configurable, as this module's definition. @returns {string} Whether it was taken. */
	lockTotal() {
		const described = Object.getOwnPropertyDescriptor(self.shop, "total");
		return Object.defineProperty(self.shop, "total", { ...described, configurable: false }) ? "locked" : "refused";
	}
};

globalThis[Symbol.for("t2482.shop")] = body;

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
