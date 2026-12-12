/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_readonly_through_heir/api/captured.mjs
 *	@Date: 2026-12-11T21:15:42-08:00 (1797052542)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T21:15:42-08:00 (1797052542)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code that writes through objects inheriting from a node: the one it kept before a run, or the one
 * `self` answers when it runs.
 * @module api_test_readonly_through_heir.api.captured
 */

import { self } from "@cldmv/slothlet/runtime";
import { report } from "../lib/writes.mjs";

let kept = null;

/**
 * Keep the node `self.data.obj` answers now.
 * @returns {void}
 */
export function keep() {
	kept = self.data.obj;
}

/**
 * Report on the node kept.
 * @returns {object} The report.
 */
export function fromKept() {
	return report(kept);
}

/**
 * Report on the node `self` answers now.
 * @returns {object} The report.
 */
export function fromSelf() {
	return report(self.data.obj);
}
