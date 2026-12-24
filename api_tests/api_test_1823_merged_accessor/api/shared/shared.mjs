/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1823_merged_accessor/api/shared/shared.mjs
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
 * @fileoverview The folder's own module of `shared`: its default object holds `me` too, with the file's getter and a setter
 * that stores four times the value (the file's stores three times).
 */
import { makeSharedHolder } from "../../lib/merged.mjs";

const holder = makeSharedHolder(4);

/**
 * What this object holds at `me` now.
 * @returns {string} "accessor", "data" or "none".
 */
holder.holdsFolder = () => {
	const described = Object.getOwnPropertyDescriptor(holder, "me");
	if (!described) return "none";
	return "get" in described ? "accessor" : "data";
};

/**
 * The state the setters of this folder module's object write to.
 * @returns {number} What the setter stored.
 */
holder.rawFolder = () => holder._me;

/**
 * Delete `me` from this folder module's object.
 * @returns {void}
 */
holder.dropFolder = () => {
	delete holder.me;
};

/**
 * Replace `me` on this folder module's object with a setter that stores what it is given.
 * @returns {void}
 */
holder.replaceFolder = () => {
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

export default holder;
