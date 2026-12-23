/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_structure_close_option/api/leaves/maker.mjs
 *	@Date: 2026-12-12T13:21:28-08:00 (1797110488)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T13:21:28-08:00 (1797110488)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that creates an instance of its own and closes a file of it.
 * @module api_test_structure_close_option.leaves.maker
 */

import slothlet from "@cldmv/slothlet";

/**
 * Create an instance with the option given, close the node of a file with several exports on it, and shut it down.
 * @param {string} base - The folder the instance loads.
 * @param {*} freeze - The value of `api.mutations.freeze`.
 * @returns {Promise<string>} `closed`, or the code of what refused it.
 */
export async function make(base, freeze) {
	const inner = await slothlet({ base, mode: "eager", silent: true, api: { mutations: { freeze } } });
	try {
		Object.preventExtensions(inner.pair);
		return "closed";
	} catch (error) {
		return error.code ?? `${error.constructor.name}: ${error.message}`;
	} finally {
		await inner.slothlet.shutdown();
	}
}
