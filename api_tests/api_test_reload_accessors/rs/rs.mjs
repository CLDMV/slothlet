/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_reload_accessors/rs/rs.mjs
 *	@Date: 2026-12-20T02:42:35-08:00 (1797763355)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T08:39:22-08:00 (1797784762)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The folder's same-named file: its default export holds accessors, beside the sibling file `sib.mjs`.
 * @module api_tests/api_test_reload_accessors/rs/rs
 */

import { state } from "../lib/state.mjs";

/** The default export: a counted getter, one answering the current object and one that throws when told to. */
export default {
	get counted() {
		state.calls += 1;
		return { s: "counted" };
	},
	get cur() {
		state.calls += 1;
		return state.cur;
	},
	get bad() {
		state.calls += 1;
		if (state.throwing) throw state.failure;
		return { s: "fine" };
	}
};
