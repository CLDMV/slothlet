/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_nested_run_setter/api/cap/cap.mjs
 *	@Date: 2026-12-12T00:10:00-08:00 (1797063000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T00:10:00-08:00 (1797063000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module keeping a node of the tree, and acting on it or on a fresh read of it.
 * @module api_test_nested_run_setter/cap
 */

import { self } from "@cldmv/slothlet/runtime";
import * as O from "../../lib/ops.mjs";

let kept;

/** Keep `data.obj`. */
export function keep() {
	kept = self.data.obj;
}

/**
 * Act on the kept node or on `self.data.obj`.
 * @param {string} kind - `kept` or `self`.
 * @param {string} op - The operation of `lib/ops.mjs`.
 * @param {...*} args - Its arguments.
 * @returns {*} Its answer.
 */
export function via(kind, op, ...args) {
	return O[op](kind === "kept" ? kept : self.data.obj, ...args);
}
