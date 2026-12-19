/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_top_owner/api/own.mjs
 *	@Date: 2026-12-16T02:11:24-08:00 (1797415884)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-16T02:25:07-08:00 (1797416707)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A node of the base module's own, which the control rows create a member on (#1483).
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * An object node of this module, held from the load.
 * @type {{box: {}}}
 */
export const node = { box: {} };

/**
 * Create a member on the module's own node.
 * @returns {string} `"done"`, or the error code it was refused with.
 * @example
 * write(); // "done"
 */
export function write() {
	try {
		self.own.node.box.acc = 5;
		return "done";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Read the member created on the module's own node.
 * @returns {number|string} What it holds, or the error code the read was refused with.
 * @example
 * read(); // 5
 */
export function read() {
	try {
		return self.own.node.box.acc;
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}
