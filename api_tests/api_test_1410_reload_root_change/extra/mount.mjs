/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1410_reload_root_change/extra/mount.mjs
 *	@Date: 2026-12-18T00:00:00+00:00 (1797552000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T00:00:00+00:00 (1797552000)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module the suite mounts at `extra` with `api.add()`; one of its functions creates a member of
 * the module's own subtree (#1410).
 * @module api_test_1410_reload_root_change.extra.mount
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * @function mount
 * @returns {string} `"extra"`.
 */
export function mount() {
	return "extra";
}

/**
 * Create the member `made` of the module's own subtree: plain JavaScript's creator owns what it creates, and a
 * reload keeps the member and its owner (see ApiManager#keepCreatedOwners, #1410).
 *
 * @function make
 * @returns {string} `"made"`.
 */
export function make() {
	self.extra.made = 1;
	return "made";
}
