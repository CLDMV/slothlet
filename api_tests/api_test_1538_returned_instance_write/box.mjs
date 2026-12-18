/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1538_returned_instance_write/box.mjs
 *	@Date: 2026-12-17T22:27:11-08:00 (1797575231)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-17T23:06:20-08:00 (1797577580)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * The class instance the api root holds at `box`. Its `who()` returns `this`, as the issue's snippet does.
 */
export default new (class Box {
	store = 1;
	who() {
		return this;
	}
})();

/**
 * Write through the instance `who()` returns, inside the flow the host runs the module in.
 * @returns {number} What `self.box.store` reads right after the write.
 */
export function bumpReturned() {
	self.box.who().store = 9;
	return self.box.store;
}

/**
 * Write through `self.box` directly, inside the flow the host runs the module in.
 * @returns {number} What `self.box.store` reads right after the write.
 */
export function bumpDirect() {
	self.box.store = 9;
	return self.box.store;
}

/**
 * Read `store` through the instance `who()` returns.
 * @returns {number} The value the returned instance holds.
 */
export function readReturned() {
	return self.box.who().store;
}
