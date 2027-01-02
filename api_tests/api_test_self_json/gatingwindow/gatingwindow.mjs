/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_json/gatingwindow/gatingwindow.mjs
 *	@Date: 2026-12-24T12:07:40-08:00 (1798142860)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T12:07:40-08:00 (1798142860)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A `toJSON` grabbed while a gating window was off, and the member a rule denies on the data it
 * serializes: the module grabs `self.toJSON` in the window, and answers what the call gives once the window is on,
 * for data another module owns. What the call gives is decided again for whoever reads it: a member a rule denies
 * after the call is gone from it, and one the rule let through again reads.
 * @module api_test_self_json.gatingwindow
 */

import { self } from "@cldmv/slothlet/runtime";

/** The `toJSON` grabbed in the window. @type {Function|null} */
let taken = null;

/** What the call the window's answer gave. @type {*|null} */
let heldView = null;

/**
 * Grab the `self` proxy's `toJSON` now.
 * @returns {string} `typeof` of what the read gave.
 */
export function grab() {
	taken = self.toJSON;
	return typeof taken;
}

/**
 * Call the `toJSON` grabbed earlier, as `JSON.stringify` would call it, and hold what it gives.
 * @returns {{held: boolean}} Whether the call gave something.
 */
export function take() {
	heldView = Reflect.apply(taken, self, []);
	return { held: heldView !== undefined };
}

/**
 * Whether the member the rule denies is on what the call gave.
 * @returns {{hidden: boolean}} The answer.
 */
export function deniedThere() {
	return { hidden: "hidden" in heldView.gwowner.item };
}

/**
 * What the held answer reads the denied member as now.
 * @returns {{hidden: string|null}} The member, or null when it is not there.
 */
export function deniedNow() {
	return { hidden: heldView.gwowner.item.hidden ?? null };
}

/**
 * Call the `toJSON` grabbed earlier with the node of another module's data as `this`, as a function attached to other
 * data runs, and answer what JSON gives for it: the plain route reads the node as this module may, so a member the
 * rules deny it stays out either way the call is routed.
 * @returns {{text: string}|{threw: string}} The JSON text of the node, or the code of what it threw.
 */
export function attached() {
	try {
		return { text: JSON.stringify(Reflect.apply(taken, self.gwowner.item, [])) };
	} catch (error) {
		return { threw: error.code ?? error.name };
	}
}
