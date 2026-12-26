/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_load_context_gate/api/x/x.mjs
 *	@Date: 2026-12-19T20:27:10+00:00 (1797712030)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T20:27:10+00:00 (1797712030)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self, context } from "@cldmv/slothlet/runtime";

/**
 * The code of an error, as a marked string.
 * @param {Error} error - The error.
 * @returns {string} The mark and the code.
 */
const marked = (error) => `!${error?.code ?? error?.name}`;

const ops = {
	call: () => self.near.plain.call(),
	get: () => self.near.plain.token
};

/**
 * Start the load of `g` by a read, when this module is the one to start it.
 * @param {string} how - "own" starts it; anything else starts nothing (the host started it, or nobody did).
 * @returns {void}
 */
const start = (how) => {
	if (how === "own") {
		try {
			String(self.g.hold.v);
		} catch {
			// a refused read starts nothing
		}
	}
};

/**
 * Wait as asked.
 * @param {string} wait - "none" or "tick" (one await).
 * @returns {Promise<void>} Settles when the wait is over.
 */
const waited = async (wait) => {
	if (wait === "tick") await 0;
};

/**
 * Optionally wait, start a load, then do one operation on `near`.
 * @param {string} how - Who starts the load (see `start`).
 * @param {string} wait - What to wait for first.
 * @param {string} op - "call" or "get".
 * @returns {Promise<string>} What the operation answered, or the marked code it was refused with.
 */
export const go = async (how, wait, op) => {
	await waited(wait);
	start(how);
	try {
		const result = ops[op]();
		return typeof result === "string" ? result : String(await result);
	} catch (error) {
		return marked(error);
	}
};

/**
 * What the run's context holds under `k`, read after the waits and the start.
 * @param {string} how - Who starts the load.
 * @param {string} wait - What to wait for first.
 * @returns {Promise<*>} The value.
 */
export const ctx = async (how, wait) => {
	await waited(wait);
	start(how);
	await 0;
	return context.k;
};
