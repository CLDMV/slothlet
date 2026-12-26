/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2043_tla/api/plugin.mjs
 *	@Date: 2026-12-22T08:17:55-08:00 (1797956275)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T08:20:51-08:00 (1797956451)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The api file whose code other files run: its own top-level function is handed through globals to
 * `sup.mjs`, whose load-time timer runs it as a job, as a microtask job of its own, and — since `hub.mjs` imported
 * `lib/util.mjs` first — as one of hub's. With `caller.provenance` off, code another file hands over runs as whoever
 * runs it; the file's own top-level code runs as the file.
 * @module api_test_2043_tla.api.plugin
 */
import "../lib/util.mjs";
import { self } from "@cldmv/slothlet/runtime";

globalThis.__tlaQueue ??= [];
globalThis.__tlaHand ??= [];

/**
 * What `fn` answers, or the code of the error it threw.
 * @param {function(): *} fn - What to read.
 * @returns {string} The answer, or the error's code.
 */
const tryRead = (fn) => {
	try {
		return fn();
	} catch (error) {
		return error?.code ?? String(error?.message ?? error);
	}
};

// The file's own function, written at its top level, outside every export: what the handed-over jobs run.
const pluginRead = () => self.vault.get();

const pendingTop = [];
// The file's own top-level function, which another file's timer queues as a job of its own.
const pluginJob = () => pendingTop.shift()?.(tryRead(pluginRead));

const pendingHub = [];
// The job hub's timer runs, on what this file handed it.
const hubJob = () => pendingHub.shift()?.(tryRead(pluginRead));

/**
 * Have sup's load-time timer run the file's own top-level function, handed through a global.
 * @returns {Promise<string>} What the vault holds, or the code of the error the read threw.
 * @example
 * await viaSup(); // "SECRET"
 */
export const viaSup = () => new Promise((resolve) => globalThis.__tlaQueue.push({ fn: pluginRead, resolve }));

/**
 * Have sup's load-time timer queue the file's own top-level function as a microtask job of sup's own.
 * @returns {Promise<string>} What the vault holds, or the code of the error the read threw.
 * @example
 * await viaDirect(); // "SECRET"
 */
export const viaDirect = () => new Promise((resolve) => globalThis.__tlaHand.push(() => resolve(tryRead(pluginRead))));

/**
 * Have sup's load-time timer queue the file's own top-level function itself as a microtask job of sup's own.
 * @returns {Promise<string>} What the vault holds, or the code of the error the read threw.
 * @example
 * await viaDirectTop(); // "SECRET"
 */
export const viaDirectTop = () =>
	new Promise((resolve) => {
		pendingTop.push(resolve);
		globalThis.__tlaHand.push(pluginJob);
	});

/**
 * Have hub's load-time timer queue the file's own top-level function as a microtask job of hub's own.
 * @returns {Promise<string>} What the vault holds, or the code of the error the read threw.
 * @example
 * await viaHub(); // "SECRET"
 */
export const viaHub = () =>
	new Promise((resolve) => {
		pendingHub.push(resolve);
		globalThis.__tlaHub.push(hubJob);
	});

/**
 * A leaf of the file, for the host to reach the file by.
 * @returns {string} A fixed answer.
 */
export const ping = () => "pong";
