/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_write_created_cross/k/own.mjs
 *	@Date: 2026-12-25T19:35:15-08:00 (1798256115)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:41:42-08:00 (1798825302)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module another test module adds over an object, exporting no `v`: it sets `v` on the node it now provides.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a step and report its outcome.
 * @param {function(): *} step - The step.
 * @returns {string} `"done"`, or the error code it was refused with.
 * @example
 * attempt(() => {}); // "done"
 */
function attempt(step) {
	try {
		step();
		return "done";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * A member of this module's own.
 * @type {number}
 */
export const extra = 1;

/**
 * Set `v` on the node this module replaced a created object with.
 * @returns {string} Its outcome.
 * @example
 * setV(); // "done"
 */
export function setV() {
	return attempt(() => {
		self.p.store.made.v = "K-set";
	});
}

/**
 * Set `v` on the node this module replaced a loaded module's object with.
 * @returns {string} Its outcome.
 * @example
 * setBoxV(); // "done"
 */
export function setBoxV() {
	return attempt(() => {
		self.z.box.data.v = "K-set";
	});
}
