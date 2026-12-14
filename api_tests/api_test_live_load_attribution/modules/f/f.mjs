/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_live_load_attribution/modules/f/f.mjs
 *	@Date: 2026-12-12T06:51:24-08:00 (1797087084)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T06:51:24-08:00 (1797087084)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { self } from "@cldmv/slothlet/runtime";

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
	call: (target) => self[target].plain.call(),
	get: (target) => self[target].plain.token,
	set: (target) => {
		self[target].plain.bag.x = 5;
		return "wrote";
	},
	put: (target) => {
		self[target].plain.added = 5;
		return "put";
	},
	del: (target) => {
		delete self[target].plain.gone;
		return "deleted";
	}
};

/**
 * Start a load by reading a member of a folder that is not loaded.
 * @param {string} how - "own" reads `slow`; "target" reads `cold`; anything else starts nothing.
 * @returns {void}
 */
const start = (how) => {
	if (how === "own") {
		try {
			String(self.slow.item.v);
		} catch {
			// a refused read starts nothing
		}
	}
	if (how === "target") {
		try {
			String(self.cold.plain.token);
		} catch {
			// a refused read starts nothing
		}
	}
};

const waits = { none: null, tick: () => 0, timer: () => new Promise((resolve) => setTimeout(resolve, 3)) };

/**
 * Optionally wait, optionally start a load, then do one operation on a target's `plain` node.
 * @param {string} how - What starts a load (see `start`).
 * @param {string} wait - "none", "tick" (an `await`) or "timer".
 * @param {string} op - "call", "get", "set", "put" or "del".
 * @param {string} target - The root folder to act on.
 * @returns {Promise<string>} What the operation answered, or the marked code it was refused with.
 */
export const go = async (how, wait, op, target) => {
	if (waits[wait]) await waits[wait]();
	start(how);
	try {
		const result = ops[op](target);
		return typeof result === "string" ? result : String(await result);
	} catch (error) {
		return marked(error);
	}
};

/**
 * The same, with no wait.
 * @param {string} how - What starts a load.
 * @param {string} op - The operation.
 * @param {string} target - The root folder to act on.
 * @returns {string} The answer.
 */
export const sync = (how, op, target) => {
	start(how);
	try {
		return ops[op](target);
	} catch (error) {
		return marked(error);
	}
};

/**
 * Write to this module's own state and add a member to it, after an `await`.
 * @param {string} how - What starts a load.
 * @returns {Promise<string>} "wrote own", or the marked code.
 */
export const own = async (how) => {
	await 0;
	start(how);
	try {
		self.f.mine.n = 7;
		self.f.extra = 1;
		return "wrote own";
	} catch (error) {
		return marked(error);
	}
};

/**
 * Start the load of `slow` by a read, after an `await`.
 * @returns {Promise<string>} "opened".
 */
export const open = async () => {
	await 0;
	start("own");
	return "opened";
};

/**
 * The path the runtime says this leaf is, after an `await`.
 * @param {string} how - What starts a load.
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
 * Start a load of a root folder's member by a call, then wait and call `near`. The call's promise is handled.
 * @param {string} folder - The folder whose load this starts.
 * @returns {Promise<string>} What the call to `near` answered, or the marked code.
 */
export const startThenGo = async (folder) => {
	await 0;
	try {
		const started = self[folder].item.go();
		started?.catch?.(() => {});
	} catch {
		// a refused call starts nothing
	}
	await pause(8);
	try {
		return String(await self.near.plain.call());
	} catch (error) {
		return marked(error);
	}
};
