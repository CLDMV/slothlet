/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_lazy_folder_changes/base/w/w.mjs
 *	@Date: 2026-12-12T05:51:01-08:00 (1797083461)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:36:48-08:00 (1798825008)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module changing `ns.alpha` through `self` from inside a run.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Assign `ns.alpha`.
 * @returns {string} `"wrote"`.
 * @example
 * write(); // "wrote"
 */
export const write = () => {
	self.ns.alpha = 9;
	return "wrote";
};

/**
 * Define `ns.alpha`.
 * @returns {string} `"defined"`.
 * @example
 * define(); // "defined"
 */
export const define = () => {
	Object.defineProperty(self.ns, "alpha", { value: 9, writable: true, enumerable: true, configurable: true });
	return "defined";
};
