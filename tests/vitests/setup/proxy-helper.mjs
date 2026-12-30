/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/proxy-helper.mjs
 *	@Date: 2026-12-29T13:49:59-08:00 (1798580999)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T14:06:01-08:00 (1798581961)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Shared Proxy harnesses the suites re-declared per file.
 * @module tests/vitests/setup/proxy-helper
 */

/**
 * A handler proxy that hides one method, so a guarded call observes the method as missing.
 * @param {object} handler - The handler object to wrap.
 * @param {string} missing - The method name to hide.
 * @returns {object} The proxy.
 */
export function withoutMethod(handler, missing) {
	return new Proxy(handler, {
		get(target, key) {
			if (key === missing) return undefined;
			const value = Reflect.get(target, key, target);
			return typeof value === "function" ? value.bind(target) : value;
		}
	});
}
