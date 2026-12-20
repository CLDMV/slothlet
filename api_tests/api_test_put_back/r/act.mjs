/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_put_back/r/act.mjs
 *	@Date: 2026-12-18T20:20:03-08:00 (1797654003)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T20:53:30-08:00 (1797656010)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that writes `self.w` the ways the put-back rows need.
 * @module api_test_put_back/r/act
 */

import { self } from "@cldmv/slothlet/runtime";

// What the module kept of `self.w`, to put back later.
let kept;

/**
 * Store a value at `self.w`.
 * @param {*} value - The value.
 * @returns {boolean} True once stored.
 */
export function set(value) {
	self.w = value;
	return true;
}

/**
 * Keep the node `self.w` is now.
 * @returns {boolean} True once kept.
 */
export function keep() {
	kept = self.w;
	return true;
}

/**
 * Store what was kept at `self.w`.
 * @returns {boolean} True once stored.
 */
export function restore() {
	self.w = kept;
	return true;
}

/**
 * Delete `self.w`.
 * @returns {boolean} True once deleted.
 */
export function remove() {
	delete self.w;
	return true;
}
