/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_top_owner/api/hook.mjs
 *	@Date: 2026-12-16T00:00:00-08:00 (1797408000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-16T03:04:53-08:00 (1797419093)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module that arms a hook whose handler creates members at the top of the api the hook hands it,
 * and reads them back (#1483). Registered unpinned (`pin: false`), the handler runs while the host fires the hook
 * with no module executing, as the hook's handed api records the write as.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a step and report its outcome.
 * @param {function(): *} step - The step.
 * @returns {*} What the step gave, or the error code it was refused with.
 * @example
 * attempt(() => {}); // "done"
 */
function attempt(step) {
	try {
		const result = step();
		return result === undefined ? "done" : result;
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Arm a `:before` hook on `leaf.defineAcc` whose handler creates members at the top of the api the hook hands it:
 * one defined with a value descriptor, one assigned. Registered with `pin: false`, so the handler runs as the
 * ambient (host) context when the host fires the hook.
 * @returns {string} `"done"`, or the error code it was refused with.
 * @example
 * arm(); // "done"
 */
export function arm() {
	return attempt(() => {
		self.slothlet.hook.on(
			"leaf.defineAcc:before",
			({ api }) => {
				Object.defineProperty(api, "hooked", { value: { v: 3 }, writable: true, enumerable: true, configurable: true });
				api.assigned = { v: 4 };
			},
			{ pin: false }
		);
	});
}

/**
 * Read the member the hook's handler defined at the top of the api.
 * @returns {number|string} What it holds, or the error code the read was refused with.
 * @example
 * readHooked(); // 3
 */
export function readHooked() {
	return attempt(() => (self.hooked ? self.hooked.v : "MISSING"));
}

/**
 * Read the member the hook's handler assigned at the top of the api.
 * @returns {number|string} What it holds, or the error code the read was refused with.
 * @example
 * readAssigned(); // 4
 */
export function readAssigned() {
	return attempt(() => (self.assigned ? self.assigned.v : "MISSING"));
}

/**
 * Arm a `:before` hook on `leaf.defineAcc` whose handler defines a member at the top of the api it was handed and
 * deletes it through the same view. Registered with `pin: false`, so the handler runs as the ambient (host) context
 * when the host fires the hook (#1483).
 * @returns {string} `"done"`, or the error code it was refused with.
 * @example
 * armDel(); // "done"
 */
export function armDel() {
	return attempt(() => {
		self.slothlet.hook.on(
			"leaf.defineAcc:before",
			({ api }) => {
				Object.defineProperty(api, "viewDel", { value: { v: 76 }, writable: true, enumerable: true, configurable: true });
				delete api.viewDel;
			},
			{ pin: false }
		);
	});
}

/**
 * Read the member the hook view's handler defined and deleted, which the host may have re-created.
 * @returns {number|string} What it holds, or the error code the read was refused with.
 * @example
 * readViewDel(); // 76
 */
export function readViewDel() {
	return attempt(() => (self.viewDel ? self.viewDel.v : "MISSING"));
}
