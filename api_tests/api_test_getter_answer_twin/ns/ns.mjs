/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_getter_answer_twin/ns/ns.mjs
 *	@Date: 2026-12-19T19:09:56-08:00 (1797736196)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T01:31:19-08:00 (1797759079)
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

/**
 * A handler that counts each trap the module's Proxy runs in `state.traps`, then does what the object would do.
 * @type {ProxyHandler<object>}
 */
const counting = new Proxy(
	{},
	{
		get(_handler, trap) {
			return (...args) => {
				state.traps[trap] = (state.traps[trap] ?? 0) + 1;
				return Reflect[trap](...args);
			};
		}
	}
);

/** The default export: data members and getters side by side. */
const exp = {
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
	},
	dswing: state.dswing,
	/**
	 * Put a new object in the data member `dswing`, as module code assigning its own export does.
	 * @returns {void}
	 */
	moveData() {
		exp.dswing = state.dswing = { s: "next" };
	},
	get nsh() {
		return state.sharedN;
	},
	dsh: state.sharedD,
	/**
	 * Hand out the function a shared twin holds as it is, not as read through the api.
	 * @param {string} key - The twin: "d" or "n".
	 * @returns {Function} The function.
	 */
	handShared(key) {
		return (key === "d" ? state.sharedD : state.sharedN).fn;
	},
	parr: new Proxy([{ a: 1 }, { a: 2 }, { a: 3 }, { a: 4 }], counting),
	darr: [{ a: 1 }, { a: 2 }, { a: 3 }, { a: 4 }],
	/**
	 * Push an object onto the data member `darr` as it is, as module code changing its own export does.
	 * @returns {number} The new length.
	 */
	pushRaw() {
		return exp.darr.push({ a: 9 });
	}
};

export default exp;
