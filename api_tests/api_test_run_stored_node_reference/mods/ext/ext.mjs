/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_stored_node_reference/mods/ext/ext.mjs
 *	@Date: 2026-12-21T20:56:47-08:00 (1797915407)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T20:56:47-08:00 (1797915407)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module mounted at runtime that stores a node it is handed in a run of its own and writes through it.
 * @module api_tests/api_test_run_stored_node_reference/mods/ext
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * Answer, so a caller can load the module before it uses it.
 * @returns {boolean} True.
 */
export function ready() {
	return true;
}

/**
 * Run a step and report whether it threw, with the error code.
 * @param {Function} step - The step.
 * @returns {Promise<{ok: boolean, value?: *, code?: string}>} The outcome.
 */
async function attempt(step) {
	try {
		return { ok: true, value: await step() };
	} catch (error) {
		return { ok: false, code: error?.code ?? String(error) };
	}
}

/**
 * In a run of its own, write the twin node directly, then store the node it was handed under a key of its own node and write through the key.
 * @param {object} node - The twin node.
 * @returns {Promise<{direct: object, stored: object}>} The outcome of each write.
 */
export async function hold(node) {
	return self.slothlet.context.run.self({}, async (v) => ({
		direct: await attempt(() => {
			v.twin.a.store = 5;
			return v.twin.a.store;
		}),
		stored: await attempt(() => {
			v.ext.kept = node;
			v.ext.kept.store = 5;
			return v.ext.kept.store;
		})
	}));
}
