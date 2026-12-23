/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_structure_close_kept/api/kp.mjs
 *	@Date: 2026-12-12T05:41:27-08:00 (1797082887)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T11:00:24-08:00 (1797102024)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that keeps a folder from `self` inside a hook handler and leaves a function for the host to call.
 * @module api_test_structure_close_kept.kp
 */

import { self } from "@cldmv/slothlet/runtime";

/** What the function the host calls later reads. */
let later = null;

/**
 * Register the hook whose handler keeps `vault`.
 * @returns {boolean} True.
 */
export function init() {
	self.slothlet.hook.on("kp.ping:before", () => {
		const vault = self.vault;
		later = () => vault.data.secret;
	});
	return true;
}

/**
 * The call the hook runs before.
 * @returns {boolean} True.
 */
export function ping() {
	return true;
}

/**
 * The function the handler left for the host.
 * @returns {Function} It reads the kept folder.
 */
export function left() {
	return later;
}
