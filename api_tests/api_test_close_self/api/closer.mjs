/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_close_self/api/closer.mjs
 *	@Date: 2026-11-30T08:32:11-08:00 (1796056331)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T08:56:20-08:00 (1796057780)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Closes its own `self` and reports what happened.
 * @module api_test_close_self.closer
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Close `self` with one of the `Object` closing functions.
 * @param {"preventExtensions"|"seal"|"freeze"} method - The function.
 * @returns {{same: boolean}|{error: string}} Whether it handed `self` back, or the error thrown.
 */
export function close(method) {
	try {
		return { same: Object[method](self) === self };
	} catch (error) {
		return { error: error.name };
	}
}

/**
 * Whether `self` reads as closed.
 * @returns {{extensible: boolean, sealed: boolean, frozen: boolean}} What `Object` says about it.
 */
export function state() {
	return { extensible: Object.isExtensible(self), sealed: Object.isSealed(self), frozen: Object.isFrozen(self) };
}
