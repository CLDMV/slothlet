/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_deny_new_members/mod-act/act/probe.mjs
 *	@Date: 2026-12-16T00:59:14-08:00 (1797411554)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-16T01:46:16-08:00 (1797414376)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The acting module's probe leaf: it works on the data module's `box` object and on `self`, reporting
 * each op's outcome under a deny default.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Run one op and report its outcome.
 * @param {function(): boolean} op - The op, which answers false when the engine refused it.
 * @returns {string} `"done"`, or the error code it was refused with.
 * @example
 * attempt(() => Reflect.set(self.data.box, "z", 1)); // "done"
 */
function attempt(op) {
	try {
		if (!op()) throw new Error("NOT_APPLIED");
		return "done";
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * The `box` object, reached from the data module's subtree.
 * @returns {object} `self.data.box`.
 * @example
 * theBox();
 */
function theBox() {
	return self.data.box;
}

/**
 * Work on the data module's `box` object, or on `self`, one op at a time.
 *
 * - `setExisting`: `Reflect.set(box, "a", 2)` — an existing key.
 * - `remove`: `Reflect.deleteProperty(box, "a")` — an existing key.
 * - `setProto`: `Reflect.setPrototypeOf(box, null)` — a change to the node itself.
 * - `preventExtensions`: `Reflect.preventExtensions(box)` — a change to the node itself.
 * - `setNew`: `Reflect.set(box, "z", 1)` — a new key.
 * - `defineNew`: `Reflect.defineProperty(box, "d", { value: 1, … })` — a new key.
 * - `setRoot`: `Reflect.set(self, "newroot", 1)` — a new root member.
 * - `setOwn`: `self.act.extra = 1` — a new member on the acting module's own node.
 *
 * @param {string} op - The op, a key of OPS.
 * @returns {string} Its outcome.
 * @example
 * probe("setNew"); // "done", or the error code the op was refused with
 */
export function probe(op) {
	switch (op) {
		case "setExisting":
			return attempt(() => Reflect.set(theBox(), "a", 2));
		case "remove":
			return attempt(() => Reflect.deleteProperty(theBox(), "a"));
		case "setProto":
			return attempt(() => Reflect.setPrototypeOf(theBox(), null));
		case "preventExtensions":
			return attempt(() => Reflect.preventExtensions(theBox()));
		case "setNew":
			return attempt(() => Reflect.set(theBox(), "z", 1));
		case "defineNew":
			return attempt(() => Reflect.defineProperty(theBox(), "d", { value: 1, configurable: true, writable: true, enumerable: true }));
		case "setRoot":
			return attempt(() => Reflect.set(self, "newroot", 1));
		case "setOwn":
			return attempt(() => {
				self.act.extra = 1;
				return true;
			});
		default:
			throw new Error(`UNKNOWN_OP: ${op}`);
	}
}
