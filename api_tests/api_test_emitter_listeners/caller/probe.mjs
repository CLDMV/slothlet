/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_listeners/caller/probe.mjs
 *	@Date: 2026-12-05T00:00:00-08:00 (1796457600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T03:41:12-08:00 (1796557272)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #700 — what a module gets from an emitter node's `listeners()` and `rawListeners()`: each shape reads
 * the table one way and runs what it holds — the first listener, or every one of them — and reports what ran.
 *
 * @module api_tests/api_test_emitter_listeners/caller/probe
 */

import { self } from "@cldmv/slothlet/runtime";

/**
 * Each shape of reading an emitter's listener table and running what it holds.
 * @type {Record<string, function(): *>}
 */
const SHAPES = {
	radioListeners: () => answer(self.callee.radio, "listeners", "evt"),
	radioRawListeners: () => answer(self.callee.radio, "rawListeners", "evt"),
	radioOnceListeners: () => answer(self.callee.radio, "listeners", "once"),
	radioOnceRawListeners: () => answer(self.callee.radio, "rawListeners", "once"),
	hubListeners: () => answer(self.callee.hub, "listeners", "evt"),
	hubRawListeners: () => answer(self.callee.hub, "rawListeners", "evt"),
	hubTable: () => table(self.callee.hub, "listeners", "evt"),
	ownListener: () => own()
};

/**
 * Read one listener table and run its first entry.
 * @param {*} node - The emitter node.
 * @param {string} method - The table reader.
 * @param {string} event - The event.
 * @returns {{length: number, kind: string, name: *|null, result: *}} What the reader gave and what running its first
 *   listener did, with what the entry answers of itself where it answers anything.
 */
function answer(node, method, event) {
	const list = node[method](event);
	const entry = list[0];
	let result;
	try {
		result = typeof entry === "function" ? entry() : null;
	} catch (error) {
		result = { refused: error?.code ?? error?.message };
	}
	// A listener held to the rules answers nothing of itself, so what it is called is read as it is told.
	let name;
	try {
		name = entry?.name ?? null;
	} catch (error) {
		name = { refused: error?.code ?? error?.message };
	}
	return { length: list.length, kind: typeof entry, name, result };
}

/**
 * Read one listener table and run every entry, each as it is told.
 * @param {*} node - The emitter node.
 * @param {string} method - The table reader.
 * @param {string} event - The event.
 * @returns {{length: number, entries: Array<{name: *, result: *}>}} What the reader gave and what running each entry
 *   did.
 */
function table(node, method, event) {
	const list = node[method](event);
	return { length: list.length, entries: list.map((entry) => describe(entry)) };
}

/**
 * What one listener answers of itself, and what running it did.
 * @param {*} entry - The listener.
 * @returns {{name: *, result: *}} What it told and what it did.
 */
function describe(entry) {
	let name;
	try {
		name = entry?.name ?? null;
	} catch (error) {
		name = { refused: error?.code ?? error?.message };
	}
	let result;
	try {
		result = typeof entry === "function" ? entry() : null;
	} catch (error) {
		result = { refused: error?.code ?? error?.message };
	}
	return { name, result };
}

/**
 * Register a listener of the reader's own through the emitter node, then find it in the table and run it: the
 * reader's own listener is handed back as itself, and every other one is held to the rules, so the one looked for is
 * told by what it answers to, whatever reading a held listener costs.
 * @returns {{found: boolean, result: *}} Whether the reader's own listener was found, and what running it did.
 */
function own() {
	const listener = function ownListener() {
		globalThis.__s700OwnRuns = (globalThis.__s700OwnRuns ?? 0) + 1;
		return "own";
	};
	self.callee.radio.on("evt", listener);
	const list = self.callee.radio.listeners("evt");
	let entry = null;
	for (const candidate of list) {
		if (typeof candidate !== "function") continue;
		try {
			if (candidate === listener || candidate.listener === listener) {
				entry = candidate;
				break;
			}
		} catch {
			// A listener held to the rules answers nothing of itself.
		}
	}
	let result;
	try {
		result = typeof entry === "function" ? entry() : null;
	} catch (error) {
		result = { refused: error?.code ?? error?.message };
	}
	return { found: entry !== null, result };
}

/**
 * Run one shape and report what it did.
 * @param {string} shape - The shape's name.
 * @returns {Promise<{value?: *, error?: string}>} The value it returned, or the code of the error it threw.
 * @public
 * @example
 * await attempt("radioListeners"); // { value: { length: 1, kind: "function", … } }
 */
export async function attempt(shape) {
	try {
		return { value: await SHAPES[shape]() };
	} catch (error) {
		return { error: error?.code ?? error?.message };
	}
}
