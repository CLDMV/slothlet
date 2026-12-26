/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_load_context_browser/api/x/x.mjs
 *	@Date: 2026-12-12T09:59:16-08:00 (1797098356)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T09:59:16-08:00 (1797098356)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self, context } from "@cldmv/slothlet/runtime";

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The code of an error, as a marked string.
 * @param {Error} error - The error.
 * @returns {string} The mark and the code.
 */
const marked = (error) => `!${error?.code ?? error?.name}`;

/** State of this module's own, written by `own`. */
export const mine = { n: 0 };

const ops = {
	call: () => self.near.plain.call(),
	get: () => self.near.plain.token,
	set: () => {
		self.near.plain.bag.x = 5;
		return "wrote";
	},
	put: () => {
		self.near.plain.added = 5;
		return "put";
	},
	del: () => {
		delete self.near.plain.gone;
		return "deleted";
	}
};

/**
 * Start the load of `y` by a read, when this module is the one to start it.
 * @param {string} how - "own" starts it; anything else starts nothing (the host started it, or nobody did).
 * @returns {void}
 */
const start = (how) => {
	if (how === "own") {
		try {
			String(self.y.item.v);
		} catch {
			// a refused read starts nothing
		}
	}
};

/**
 * Wait as asked.
 * @param {string} wait - "none", "tick", "ticks" (two awaits) or "timer" (5 ms).
 * @returns {Promise<void>} Settles when the wait is over.
 */
const waited = async (wait) => {
	if (wait === "tick") await 0;
	if (wait === "ticks") {
		await 0;
		await 0;
	}
	if (wait === "timer") await pause(5);
};

/**
 * Optionally wait, start a load, then do one operation on `near`.
 * @param {string} how - Who starts the load (see `start`).
 * @param {string} wait - What to wait for first.
 * @param {string} op - "call", "get", "set", "put" or "del".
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
 * Write to this module's own state, then add a member to it.
 * @param {string} how - Who starts the load.
 * @returns {Promise<string>} "wrote own", or the marked code.
 */
export const own = async (how) => {
	await 0;
	start(how);
	try {
		self.x.mine.n = 7;
		self.x.extra = 1;
		return "wrote own";
	} catch (error) {
		return marked(error);
	}
};

/**
 * The path the runtime says this leaf is.
 * @param {string} how - Who starts the load.
 * @returns {Promise<string>} The path, or the marked code.
 */
export const who = async (how) => {
	await 0;
	start(how);
	try {
		return self.slothlet.metadata.self().path.join(".");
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

/**
 * Start the load, then ask another module for what the run's context holds under `k`.
 * @returns {Promise<*>} The value.
 */
export const other = async () => {
	start("own");
	await 0;
	return self.z.read();
};
