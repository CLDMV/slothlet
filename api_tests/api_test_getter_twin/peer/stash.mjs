/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_twin/peer/stash.mjs
 *	@Date: 2026-12-12T14:19:11-08:00 (1797113951)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T14:19:11-08:00 (1797113951)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that runs a function it was handed and reports the outcome.
 */
import { self } from "@cldmv/slothlet/runtime";

let kept = null;

export default {
	/**
	 * Keep what a read of a path gives this module.
	 * @param {string} path - The path.
	 * @returns {string} Whether it worked.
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
	 * Hand on what was kept.
	 * @returns {*} It.
	 */
	hand() {
		return kept;
	},
	/**
	 * Run a function handed in.
	 * @param {Function} fn - The function.
	 * @returns {*} What it returned, or the code of the error it was refused with.
	 */
	run(fn) {
		try {
			return fn();
		} catch (error) {
			return error?.code ?? error?.name ?? String(error);
		}
	}
};
