/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_accessor_carry/api/ops.mjs
 *	@Date: 2026-12-12T10:50:42-08:00 (1797101442)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T10:50:42-08:00 (1797101442)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module-code surfaces for the rows: `self` inside the run, and a node captured before it.
 * @module api_tests/api_test_run_accessor_carry/api/ops
 */

import { self } from "@cldmv/slothlet/runtime";

const captured = { obj: null, acc: null };

/**
 * Keep the nodes the module reads through `self` now.
 * @returns {void}
 */
export function capture() {
	captured.obj = self.data.obj;
	captured.acc = self.data.acc;
}

/**
 * Define an accessor over `x` on `data.obj` and assign to it.
 * @param {"self"|"captured"} where - Through `self` now, or the node kept before the run.
 * @returns {{x: number, set: string}} What `x` holds and the kind of the member's setter.
 */
export function defineAndAssign(where) {
	const on = where === "captured" ? captured.obj : self.data.obj;
	Object.defineProperty(on, "l", {
		get() {
			return this.x;
		},
		set(v) {
			this.x = v;
		},
		enumerable: true,
		configurable: true
	});
	on.l = 50;
	return { x: on.x, set: typeof Object.getOwnPropertyDescriptor(on, "l")?.set };
}

/**
 * Write the setter of `data.acc`.
 * @param {"self"|"captured"} where - The route.
 * @returns {number} What `x` holds.
 */
export function writeAccessor(where) {
	const on = where === "captured" ? captured.acc : self.data.acc;
	on.sx = 30;
	return on.x;
}

/**
 * Read the getter of `data.acc`.
 * @param {"self"|"captured"} where - The route.
 * @returns {number} What the getter answers.
 */
export function readGetter(where) {
	const on = where === "captured" ? captured.acc : self.data.acc;
	return on.gx;
}

/**
 * Write the setter of `data.acc` again.
 * @param {"self"|"captured"} where - The route.
 * @returns {number} What `x` holds.
 */
export function writeSetter(where) {
	const on = where === "captured" ? captured.acc : self.data.acc;
	on.sx = 5;
	return on.x;
}
