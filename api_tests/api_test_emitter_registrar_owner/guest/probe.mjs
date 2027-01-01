/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_emitter_registrar_owner/guest/probe.mjs
 *	@Date: 2026-12-21T14:13:09-08:00 (1797891189)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T14:13:44-08:00 (1797891224)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #700 — what a module reading another module's listener table gets: each shape reads the table one way
 * (`listeners`, `rawListeners`, or `getEventListeners`) and runs the first entry, reporting the stage the answer came
 * from — the read refused, or the entry handed and what running it did.
 *
 * @module api_tests/api_test_emitter_registrar_owner/guest/probe
 */

import { getEventListeners } from "node:events";
import { self } from "@cldmv/slothlet/runtime";

/**
 * The emitter nodes the reader reads, reached through the node.
 * @type {Record<string, function(): *>}
 */
const NODES = {
	plain: () => self.bus.plain,
	lay: () => self.bus.lay
};

/**
 * The shapes that read a listener table one way.
 * @type {Record<string, function(*): *>}
 */
const READERS = {
	listeners: (node) => node.listeners("evt"),
	rawListeners: (node) => node.rawListeners("evt"),
	getEventListeners: (node) => getEventListeners(node, "evt")
};

/**
 * Read one listener table and run its first entry, reporting the stage the answer came from.
 * @param {string} shape - The emitter node to read, `"plain"` or `"lay"`.
 * @param {string} reader - The table reader, `"listeners"`, `"rawListeners"` or `"getEventListeners"`.
 * @returns {{stage: "read"|"call", value?: *, error?: string}} The stage, the value the entry returned, or the code
 *   of the error the read or the entry threw.
 * @public
 * @example
 * await attempt("plain", "listeners"); // { stage: "call", value: "vault" }
 */
export async function attempt(shape, reader) {
	let node;
	try {
		node = NODES[shape]();
	} catch (error) {
		return { stage: "read", error: error?.code ?? error?.message };
	}
	let list;
	try {
		list = READERS[reader](node);
	} catch (error) {
		return { stage: "read", error: error?.code ?? error?.message };
	}
	const entry = list[0];
	try {
		return { stage: "call", value: typeof entry === "function" ? await entry() : null };
	} catch (error) {
		return { stage: "call", error: error?.code ?? error?.message };
	}
}
