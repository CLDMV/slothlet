/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_listeners_node_route/ext/probe.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T00:00:00-08:00 (1797667200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1761 — a module mounted with `api.add` reading the listener table of an emitter a method of the root
 * module returns, straight from the root module and relayed through another module mounted with `api.add`: `table`
 * reads it one way and runs its first entry, `own` registers the reader's own listener first and runs that one.
 */
import { self } from "@cldmv/slothlet/runtime";

/** How the reader reaches each emitter. */
const EMITTERS = {
	layRet: () => self.lay.ret.get(),
	plainRet: () => self.plain.ret.get(),
	relayLayRet: () => self.relay.hub.get("layRet"),
	relayPlainRet: () => self.relay.hub.get("plainRet")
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
 * Read an emitter's listener table and run its first entry.
 * @param {string} name - Which emitter.
 * @param {string} reader - `listeners` or `rawListeners`.
 * @returns {*} What the table held and what running its first entry did, or `{ error: code }`.
 */
export function table(name, reader) {
	try {
		const list = EMITTERS[name]()[reader]("evt");
		const entry = list[0];
		return { length: list.length, kind: typeof entry, result: typeof entry === "function" ? attempt(() => entry()) : null };
	} catch (error) {
		return { error: error?.code ?? error?.message };
	}
}

/**
 * Register the reader's own listener, read the table back and run the entry.
 * @param {string} name - Which emitter.
 * @param {string} reader - `listeners` or `rawListeners`.
 * @returns {*} Whether the table held the listener itself and what running it did, or `{ error: code }`.
 */
export function own(name, reader) {
	try {
		const emitter = EMITTERS[name]();
		const listener = function extListener() {
			return "own";
		};
		emitter.on("own", listener);
		const list = emitter[reader]("own");
		const answer = { found: list.includes(listener), result: attempt(() => list[0]()) };
		emitter.removeAllListeners("own");
		return answer;
	} catch (error) {
		return { error: error?.code ?? error?.message };
	}
}
