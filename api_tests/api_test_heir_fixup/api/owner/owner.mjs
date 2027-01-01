/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_heir_fixup/api/owner/owner.mjs
 *	@Date: 2026-12-12T03:20:00-08:00 (1797074400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:36:13-08:00 (1798824973)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module that defines an accessor on the gate in a run, whose setter changes this module's own state.
 * @module api_test_heir_fixup.api.owner.owner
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

/** @returns {string} The state the setter changed. */
export function state_() {
	return state;
}
