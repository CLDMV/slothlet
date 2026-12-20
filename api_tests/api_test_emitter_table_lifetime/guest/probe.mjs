/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_table_lifetime/guest/probe.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T00:00:00-08:00 (1797753600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1761 — reads the long-lived emitter's listener table: through the emitter's nodes by `_events`,
 * running each listener it finds once.
 */
import { self } from "@cldmv/slothlet/runtime";

/** How the reader reaches the emitter. */
const EMITTERS = {
	plain: () => self.bus.plain,
	lay: () => self.bus.lay
};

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
 * Read the table each way through each route and run what was found.
 * @returns {Array<*>} What running each entry did.
 */
export function readAll() {
	const out = [];
	for (const reach of Object.values(EMITTERS)) {
		const emitter = reach();
		const table = emitter._events;
		out.push(attempt(() => table.evt()));
	}
	return out;
}

/**
 * Read the table inside a run this leaf opens itself.
 * @returns {Promise<Array<*>>} What {@link readAll} answers there.
 */
export function readAllInRun() {
	return self.slothlet.context.run({}, () => readAll());
}
