/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_merged_accessor/api/shared.mjs
 *	@Date: 2026-12-23T03:51:57-08:00 (1798026717)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T13:34:52-08:00 (1798061692)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The file of `shared`, beside the folder of the same name: its default object holds `me`, the accessor
 * the folder's object holds too, made of the same two functions.
 */
import { self } from "@cldmv/slothlet/runtime";
import { makeSharedHolder } from "../lib/merged.mjs";

const holder = makeSharedHolder();

/**
 * The state the setters of this file's object write to.
 * @returns {number} What the setter stored.
 */
holder.rawFile = () => holder._me;

/**
 * Delete `me` from this file's object.
 * @returns {void}
 */
holder.dropFile = () => {
	delete holder.me;
};

/**
 * Replace `me` on this file's object with a setter that stores what it is given.
 * @returns {void}
 */
holder.replaceFile = () => {
	Object.defineProperty(holder, "me", {
		get() {
			return this._me;
		},
		set(value) {
			this._me = value;
		},
		enumerable: true,
		configurable: true
	});
};

/**
 * A module write through its own `self`.
 * @param {number} value - The value.
 * @returns {void}
 */
holder.writeByModule = (value) => {
	self.shared.me = value;
};

export default holder;
