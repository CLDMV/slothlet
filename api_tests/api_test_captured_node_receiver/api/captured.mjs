/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_captured_node_receiver/api/captured.mjs
 *	@Date: 2026-12-12T04:53:30+00:00 (1797051210)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T20:53:30-08:00 (1797051210)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that keeps a node it read through `self` and uses it later, beside the node read through
 * `self` at the time (#1278).
 * @module api_test_captured_node_receiver.api.captured
 */

import { self } from "@cldmv/slothlet/runtime";
import { report } from "../lib/report.mjs";

let kept = null;

/**
 * Keep the node `self.data.obj` answers now.
 * @returns {void}
 */
export function keep() {
	kept = self.data.obj;
}

/**
 * Report on the node kept, from a call of this module's.
 * @param {number} x - What the node's `x` is set to first.
 * @returns {object} The report.
 */
export function fromKept(x) {
	return report(kept, x);
}

/**
 * Report on the node `self` answers now, from a call of this module's.
 * @param {number} x - What the node's `x` is set to first.
 * @returns {object} The report.
 */
export function fromSelf(x) {
	return report(self.data.obj, x);
}
