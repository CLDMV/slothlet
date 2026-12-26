/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_handed_before/user/user.mjs
 *	@Date: 2026-12-20T08:26:22-08:00 (1797783982)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T08:39:18-08:00 (1797784758)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that keeps what `ns` hands it and calls it: the rows deny it the getters' paths.
 * @module api_tests/api_test_getter_handed_before/user/user
 */

import { self } from "@cldmv/slothlet/runtime";

/** What the module was handed, by a label the rows give. */
const kept = new Map();

/** The function inside what a way hands out. */
const inner = { direct: (value) => value, object: (value) => value.fn, array: (value) => value[0], promise: (value) => value };

/**
 * Take a function from `ns` and keep it.
 * @param {string} label - The label to keep it under.
 * @param {string} way - How it is handed out.
 * @param {string} kind - `get` for the one a getter answers, `data` for its data twin.
 * @returns {Promise<boolean>} True once kept.
 */
export const take = async (label, way, kind) => {
	const handed = way === "promise" ? await self.ns.hand(way, kind) : self.ns.hand(way, kind);
	kept.set(label, inner[way](handed));
	return true;
};

/**
 * Read a member of `ns`, without calling it.
 * @param {string} key - The member.
 * @returns {string} `read`, or the code of what the read threw.
 */
export const read = (key) => {
	try {
		void self.ns[key];
		return "read";
	} catch (error) {
		return error?.code ?? String(error);
	}
};

/**
 * Call a kept function.
 * @param {string} label - Its label.
 * @returns {Promise<string>} What it answered, or the code of what it threw.
 */
export const call = async (label) => {
	try {
		return await kept.get(label)();
	} catch (error) {
		return error?.code ?? String(error);
	}
};

/**
 * Call a function handed in.
 * @param {Function} fn - The function.
 * @returns {*} What it answered.
 */
export const run = (fn) => fn();

/**
 * Hand a kept function on to `other`, which calls it.
 * @param {string} label - Its label.
 * @returns {Promise<string>} What it answered, or the code of what it threw.
 */
export const pass = async (label) => {
	try {
		return await self.other.run(kept.get(label));
	} catch (error) {
		return error?.code ?? String(error);
	}
};
