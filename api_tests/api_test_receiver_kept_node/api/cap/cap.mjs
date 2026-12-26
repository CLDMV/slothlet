/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_receiver_kept_node/api/cap/cap.mjs
 *	@Date: 2026-12-11T22:26:42-08:00 (1797056802)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-13T14:12:09-08:00 (1797199929)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that keeps three nodes before a run and writes through them, with another as the receiver.
 * @module api_test_receiver_kept_node.api.cap.cap
 */

import { self } from "@cldmv/slothlet/runtime";
import { write } from "../../lib/ops.mjs";

let kept = null;

/** Keep the nodes. */
export function keep() {
	kept = { a: self.data.obj, b: self.data.other, c: self.data.inst };
}

/**
 * Make a write through the nodes kept.
 * @param {string} kind - The write.
 * @returns {object} What it answered.
 */
export function go(kind) {
	return write(kind, kept);
}

/**
 * What `self` and the kept nodes hold as `n` now.
 * @returns {object} What each holds.
 */
export function held() {
	return {
		viaSelf: [self.data.obj.n, self.data.other.n, self.data.inst.n],
		viaKept: [kept.a.n, kept.b.n, kept.c.n]
	};
}
