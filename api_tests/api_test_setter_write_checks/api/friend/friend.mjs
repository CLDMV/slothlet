/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_setter_write_checks/api/friend/friend.mjs
 *	@Date: 2026-12-12T00:30:00-08:00 (1797064200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T00:30:00-08:00 (1797064200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that writes to `data.gate` in the ways the rows try, through `self` or through a node it kept.
 * @module api_test_setter_write_checks.api.friend.friend
 */

import { self } from "@cldmv/slothlet/runtime";

const KEYS = { cs: "cs", ps: "ps", sc: Symbol.for("slothlet.test.setter.sc"), late: "late", plain: "plain" };
let held;

/** Keep `data.gate`. */
export function capture() {
	held = self.data.gate;
}

/**
 * Write to the gate.
 * @param {string} how - `assign`, `heir`, `reflect` or `super`.
 * @param {string} key - A key of KEYS.
 * @param {boolean} useHeld - Write through the node kept before, not through `self`.
 * @returns {string} `accepted` when the write did not throw.
 */
export function go(how, key, useHeld) {
	const gate = useHeld ? held : self.data.gate;
	const name = KEYS[key];
	switch (how) {
		case "assign":
			gate[name] = "CHANGED";
			break;
		case "heir":
			Object.create(gate)[name] = "CHANGED";
			break;
		case "reflect":
			Reflect.set(gate, name, "CHANGED", {});
			break;
		case "super":
			({
				__proto__: gate,
				f() {
					super[name] = "CHANGED";
				}
			}).f();
			break;
	}
	return "accepted";
}
