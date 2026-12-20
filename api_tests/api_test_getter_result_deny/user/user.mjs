/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_result_deny/user/user.mjs
 *	@Date: 2026-12-18T00:40:43-08:00 (1797583243)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T16:59:43-08:00 (1797728383)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module the rules deny the getter's path: it reports what reads, calls and writes through the
 * getter's result and through the data member answer.
 * @module api_tests/api_test_getter_result_deny/user/user
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Run an operation, reporting what it gave or threw.
 * @param {Function} operation - The operation.
 * @returns {{value?: unknown, error?: string}} The outcome.
 */
const attempt = (operation) => {
	try {
		return { value: operation() };
	} catch (error) {
		return { error: error?.code ?? String(error?.name ?? error) };
	}
};

/** A read of the data member's `s`, the behavior the getter's result should answer the same. */
export const readDataS = () => attempt(() => self.ns.d.s);

/** A call of the data member's `fn`. */
export const callDataFn = () => attempt(() => self.ns.d.fn());

/** A read through the object the getter returns. */
export const readS = () => attempt(() => self.ns.n.s);

/** A call of the function the getter's result holds. */
export const callFn = () => attempt(() => self.ns.n.fn());

/** A read of the getter itself: what kind of value reading `self.ns.n` answers the module. */
export const readGetter = () => attempt(() => typeof self.ns.n);

/** A read of the data member itself: what kind of value reading `self.ns.d` answers the module. */
export const readData = () => attempt(() => typeof self.ns.d);

/** A write under the object the getter returns. */
export const writeS = () =>
	attempt(() => {
		self.ns.n.s = "changed";
		return self.ns.n.s;
	});

/** A write to the data member's `s`, the control a write under the getter should answer the same. */
export const writeDataS = () =>
	attempt(() => {
		self.ns.d.s = "changed";
		return self.ns.d.s;
	});
