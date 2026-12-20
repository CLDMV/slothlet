/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_answer_twin/ns/ns.mjs
 *	@Date: 2026-12-19T19:09:56-08:00 (1797736196)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T23:06:39-08:00 (1797750399)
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

/** The object the data member `dh` holds: a function the module hands out as it is. */
const storedH = {
	fn() {
		return "called";
	}
};

/** The object the getter `nh` answers on every read: the same shape as {@link storedH}. */
const heldH = {
	fn() {
		return "called";
	}
};

/** The default export: data members and getters side by side. */
export default {
	d: { s: "value", inner: { t: "deep" } },
	dp: "text",
	dh: storedH,
	get nh() {
		return heldH;
	},
	/**
	 * Hand out the function a twin holds as it is, not as read through the api.
	 * @param {string} key - The twin: "d" or "n".
	 * @returns {Function} The function.
	 */
	handRaw(key) {
		return (key === "d" ? storedH : heldH).fn;
	},
	/**
	 * Call a function handed in.
	 * @param {Function} callback - The function.
	 * @returns {*} What it answered.
	 */
	invoke(callback) {
		return callback();
	},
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
