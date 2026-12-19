/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_write_created_cross/a/peer.mjs
 *	@Date: 2026-12-19T13:39:12-08:00 (1797716352)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T13:57:21-08:00 (1797717441)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The first module's code that replaces and deletes a member another module created on its node.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a step and report its outcome.
 * @param {function(): *} step - The step.
 * @returns {string} `"done"` or the step's result, or the error code it was refused with.
 * @example
 * attempt(() => {}); // "done"
 */
function attempt(step) {
	try {
		const result = step();
		return typeof result === "string" ? result : "done";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Replace the member `made` on the first module's node.
 * @returns {string} Its outcome.
 * @example
 * replaceMade();
 */
export function replaceMade() {
	return attempt(() => {
		self.p.store.made = "peer";
	});
}

/**
 * Delete the member `made` on the first module's node.
 * @returns {string} Its outcome.
 * @example
 * deleteMade();
 */
export function deleteMade() {
	return attempt(() => {
		if (!delete self.p.store.made) throw new Error("NOT_DELETED");
	});
}
