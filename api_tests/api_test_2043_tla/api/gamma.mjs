/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2043_tla/api/gamma.mjs
 *	@Date: 2026-12-22T08:17:41-08:00 (1797956261)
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
 * @fileoverview The api file that waits on `lib/shared2.mjs`, whose load `beta.mjs` started with a dynamic `import()`
 * while its own load was still going. Its top level runs when the shared module is ready, inside that load's flow, and
 * starts a timer there: a load nested in a load, whose jobs are the file's own.
 * @module api_test_2043_tla.api.gamma
 */
import "../lib/arrived2.mjs";
import "../lib/shared2.mjs";
import { self } from "@cldmv/slothlet/runtime";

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

const jobs = [];
// An ordinary timer, started at the file's top level, which runs what the file queues on it.
const timer = setInterval(() => jobs.shift()?.(), 1);
timer.unref?.();

/**
 * Read the vault from the job the timer runs; the job is written inside this leaf.
 * @returns {Promise<string>} What the vault holds, or the code of the error the read threw.
 * @example
 * await viaTimer(); // "SECRET"
 */
export const viaTimer = () => new Promise((resolve) => jobs.push(() => resolve(tryRead(() => self.vault.get()))));

/**
 * A leaf of the file, for the host to reach the file by.
 * @returns {string} A fixed answer.
 */
export const ping = () => "pong";
