/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_in_host_run_depth/r/act.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T20:54:34-08:00 (1797656074)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module whose object reads `"v" in self` at the bottom of a recursion in a function of its own file that is no
 * export, when the host reads it.
 * @module api_test_self_in_host_run_depth/r/act
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Call `fn` at the bottom of `depth` nested calls.
 * @param {number} depth - How deep.
 * @param {function(): *} fn - What to call.
 * @returns {*} What `fn` returned.
 */
function recurse(depth, fn) {
	return depth === 0 ? fn() : recurse(depth - 1, fn);
}

/**
 * Read `"v" in self`: a function of the file outside every export.
 * @returns {boolean} Whether `v` is there.
 */
const readsV = () => "v" in self;

/**
 * Make an object whose getter, inside this leaf, reads `"v" in self` `depth` calls deep through functions of the file that are
 * no export.
 * @param {number} depth - How deep.
 * @returns {{x: boolean}} The object.
 */
export function make(depth) {
	return {
		get x() {
			return recurse(depth, readsV);
		}
	};
}

/**
 * A second leaf of the file: code outside every export is only told from a leaf when a file has more than one.
 * @returns {number} One.
 */
export function other() {
	return 1;
}
