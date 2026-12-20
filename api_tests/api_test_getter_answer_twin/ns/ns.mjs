/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_answer_twin/ns/ns.mjs
 *	@Date: 2026-12-19T19:09:56-08:00 (1797736196)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T19:52:02-08:00 (1797738722)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The module whose getters answer each kind of value the getter-answer-twin rows read, beside data
 * members holding the same kinds.
 * @module api_tests/api_test_getter_answer_twin/ns/ns
 */

import { state } from "../lib/state.mjs";

/** The default export: data members and getters side by side. */
export default {
	d: { s: "value", inner: { t: "deep" } },
	dp: "text",
	get counted() {
		state.calls += 1;
		return state.counted;
	},
	get stable() {
		return state.stable;
	},
	get fresh() {
		return { s: "value", inner: { t: "deep" } };
	},
	get prim() {
		return "text";
	},
	get broken() {
		throw state.failure;
	},
	get swing() {
		return state.swing;
	}
};
