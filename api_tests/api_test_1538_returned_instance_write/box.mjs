/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1538_returned_instance_write/box.mjs
 *	@Date: 2026-12-17T22:27:11-08:00 (1797575231)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T00:46:22-08:00 (1797583582)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * A custom symbol key the api root's `box` instance holds a method at, read through the registry so the suite's host
 * rows reach the same method the module reads.
 */
export const boxTag = Symbol.for("slothlet-1538-box-tag");

/**
 * The class instance the api root holds at `box`. Its `who()` returns `this`, as the issue's snippet does, and its
 * symbol-keyed method does the same.
 */
export default new (class Box {
	store = 1;
	who() {
		return this;
	}
	[boxTag]() {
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

/**
 * Write through the instance the symbol-keyed method returns, inside the flow the host runs the module in.
 * @returns {number} What `self.box.store` reads right after the write.
 */
export function bumpSymbolReturned() {
	self.box[boxTag]().store = 9;
	return self.box.store;
}
