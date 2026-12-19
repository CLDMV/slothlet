/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_echo_sibling/guest/guest.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T15:23:47-08:00 (1797722627)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

/** What reading a member answers, or the error code reading it threw. */
const attempt = (fn) => {
	try {
		return fn();
	} catch (error) {
		return error.code ?? error.message;
	}
};

/**
 * Reads a module's default export as this module: its echo from a getter and from a method, its `store` directly and
 * through the echo.
 * @param {string} [name] - The module: `box` (beside a named export) or `alone` (the default alone in its file).
 * @returns {object} The answers.
 */
export function probe(name = "box") {
	const box = self[name];
	return {
		me: box.me === box,
		self: attempt(() => box.self() === box),
		store: attempt(() => box.store),
		throughThis: attempt(() => box.me.store)
	};
}

/**
 * Reads a twin box (`lay` beside a named export, `nolay` alone in its file) as this module: what each member that
 * returns `this` answers, whether it is the node, and what a second instance's private field reads.
 * @param {string} which - `lay` or `nolay`.
 * @returns {object} The answers.
 */
export function twin(which) {
	const b = self[which].box;
	return {
		me: attempt(() => b.me === b),
		self: attempt(() => b.self() === b),
		inherited: attempt(() => b.inherited() === b),
		ownFn: attempt(() => b.ownFn() === b),
		secret: attempt(() => b.self().secret()),
		sib: attempt(() => b.sib().secret())
	};
}
