/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_table_member/api/caller/probe.mjs
 *	@Date: 2026-12-19T16:44:24-08:00 (1797727464)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T17:02:29-08:00 (1797728549)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #700 — what a module gets from the listener table of an emitter it reads as a member of a node: each
 * shape reads the table one way and runs its first entry, and `own` registers the reader's own listener first and runs
 * that one.
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Run a function, reporting its result or the code it threw.
 * @param {Function} fn - The function.
 * @returns {*} What it returned, or `{ refused: code }`.
 */
function attempt(fn) {
	try {
		return fn();
	} catch (error) {
		return { refused: error?.code ?? error?.message };
	}
}

/**
 * Read a table and run its first entry.
 * @param {string} method - `listeners` or `rawListeners`.
 * @param {string} event - The event.
 * @returns {{length: number, kind: string, result: *}} What the table held and what running its first entry did.
 */
function first(method, event) {
	const list = self.callee.holder.bus[method](event);
	const entry = list[0];
	return { length: list.length, kind: typeof entry, result: typeof entry === "function" ? attempt(() => entry()) : null };
}

/**
 * Each shape of reading the table.
 * @param {string} shape - `listeners`, `rawListeners`, `onceListeners`, `onceRawListeners` or `own`.
 * @returns {*} What the shape did, or `{ error: code }` when reading the table threw.
 */
export function table(shape) {
	try {
		if (shape === "listeners") return first("listeners", "evt");
		if (shape === "rawListeners") return first("rawListeners", "evt");
		if (shape === "onceListeners") return first("listeners", "once");
		if (shape === "onceRawListeners") return first("rawListeners", "once");
		const listener = function ownListener() {
			return "own";
		};
		self.callee.holder.bus.on("own", listener);
		const list = self.callee.holder.bus.listeners("own");
		return { found: list.includes(listener), result: attempt(() => list[0]()) };
	} catch (error) {
		return { error: error?.code ?? error?.message };
	}
}
