/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_result_rules/peer/stash.mjs
 *	@Date: 2026-12-12T00:00:00-08:00 (1797062400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T00:00:00-08:00 (1797062400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that keeps what one of its own reads gave it and hands it back to whoever asks — the way
 * one module passes an object it read to another.
 */
import { self } from "@cldmv/slothlet/runtime";

/** What keep stored. */
let kept = null;

export default {
	/**
	 * Read a member by dotted path and keep it.
	 * @param {string} path - The member's dotted api path.
	 * @returns {string} `"kept"`, or the refusal's code.
	 * @example
	 * keep("store.obj"); // "kept"
	 */
	keep(path) {
		try {
			let node = self;
			for (const part of path.split(".")) node = node[part];
			kept = node;
			return "kept";
		} catch (error) {
			return error?.code ?? error?.name ?? String(error);
		}
	},
	/**
	 * Hand what keep stored back.
	 * @returns {*} The kept member, or the refusal's code.
	 * @example
	 * hand(); // { s: "value" }
	 */
	hand() {
		try {
			return kept;
		} catch (error) {
			return error?.code ?? error?.name ?? String(error);
		}
	}
};
