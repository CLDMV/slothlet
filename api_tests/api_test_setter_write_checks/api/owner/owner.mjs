/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_setter_write_checks/api/owner/owner.mjs
 *	@Date: 2026-12-12T00:30:00-08:00 (1797064200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T00:30:00-08:00 (1797064200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that defines an accessor on `data.gate`, whose setter changes this module's own state.
 * @module api_test_setter_write_checks.api.owner.owner
 */

import { self } from "@cldmv/slothlet/runtime";

let state = "untouched";

/** Define `late` on the gate, as the code of a run. */
export function define() {
	Object.defineProperty(self.data.gate, "late", {
		get() {
			return state;
		},
		set(value) {
			state = value;
		},
		enumerable: true,
		configurable: true
	});
}

/** Put the state back. */
export function reset() {
	state = "untouched";
}

/**
 * The state the setter changed.
 * @returns {*} The state.
 */
export function state_() {
	return state;
}
