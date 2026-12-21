/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_shared_fn/user/user.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T16:51:39-08:00 (1797814299)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module the rows deny: it keeps what `ns` hands it and calls it.
 * @module api_tests/api_test_getter_shared_fn/user/user
 */

import { self } from "@cldmv/slothlet/runtime";

/** What the module was handed, by a label the rows give. */
const kept = new Map();

/**
 * Take what a module hands out and keep the function inside it.
 * @param {string} label - The label to keep it under.
 * @param {boolean} inside - Whether the hand-out put it inside an object.
 * @param {string} mount - The module that hands it out.
 * @param {string} kind - The member of the module that hands it out.
 * @returns {Promise<boolean>} True once kept.
 */
export const take = async (label, inside, mount, kind) => {
	const handed = self[mount][kind](inside);
	kept.set(label, inside ? handed.fn : handed);
	return true;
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
