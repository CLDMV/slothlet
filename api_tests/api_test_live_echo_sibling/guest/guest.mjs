/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_echo_sibling/guest/guest.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T16:10:39-08:00 (1797725439)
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

/**
 * Uses an emitter node (`lay` beside a named export, `nolay` alone in its file) as this module: `on` with a listener
 * of this module's own, whether it hands back the node, `listenerCount`, `listeners` and `emit`.
 * @param {string} which - `lay` or `nolay`.
 * @returns {object} The answers, or the error code each threw.
 */
export function emitter(which) {
	const em = self[which].em;
	let heard = 0;
	const listener = () => {
		heard += 1;
	};
	const on = attempt(() => em.on("ping", listener) === em);
	return {
		on,
		listenerCount: attempt(() => em.listenerCount("ping")),
		listeners: attempt(() => em.listeners("ping").includes(listener)),
		emit: attempt(() => em.emit("ping")),
		heard
	};
}

/**
 * Steers the methods of a twin box (`lay` beside a named export, `nolay` alone in its file) onto other receivers as
 * this module: `.call()` and `.bind()` onto a plain object, and a bare call of a method taken off the node. Each answers
 * whether the method ran on the receiver it was given, as plain JS runs it.
 * @param {string} which - `lay` or `nolay`.
 * @returns {object} The answers, or the error code each threw.
 */
export function steer(which) {
	const b = self[which].box;
	const o = {};
	return {
		selfCall: attempt(() => b.self.call(o) === o),
		selfBind: attempt(() => b.self.bind(o)() === o),
		ownFnCall: attempt(() => b.ownFn.call(o) === o),
		ownFnBind: attempt(() => b.ownFn.bind(o)() === o),
		selfBare: attempt(() => {
			const taken = b.self;
			return taken() === undefined;
		}),
		ownFnBare: attempt(() => {
			const taken = b.ownFn;
			return taken() === undefined;
		})
	};
}

/**
 * Runs a method another module handed over on a twin box node as this module reads it, and bare.
 * @param {Function} fn - The method handed over.
 * @param {string} which - `lay` or `nolay`: the node to run it on.
 * @returns {object} Whether it ran on the node it was given, and whether a bare call ran on no receiver.
 */
export function handed(fn, which) {
	const b = self[which].box;
	return {
		call: attempt(() => fn.call(b) === b),
		bare: attempt(() => fn() === undefined)
	};
}
