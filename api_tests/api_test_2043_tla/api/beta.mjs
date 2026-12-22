/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2043_tla/api/beta.mjs
 *	@Date: 2026-12-21T22:24:17-08:00 (1797920657)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T22:24:17-08:00 (1797920657)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The api file that waits on `lib/shared.mjs`, which `alpha.mjs` started loading. Its top level runs when
 * the shared module is ready, inside that file's load, and reads the vault there, then starts everything the file's own
 * code runs later: a timer, a promise continuation, an async function. The vault reads are the file's own module's,
 * whatever `permissions.caller.provenance` says (docs/PERMISSIONS.md, "Code a file starts while it loads"); the read at
 * the file's own top level is refused, as the file is still loading while it runs, and so are the reads the promise
 * continuation and the async function pick up, which have no module to run as. One read is the file's own top-level
 * code, run once while the load it is evaluated in is still going; one is what the timer's queued job runs; one is the
 * async timer's own code past its first `await`; one is what a promise continuation the file started runs; and one is
 * what an async function the file started runs past its first `await`.
 * @module api_test_2043_tla.api.beta
 */
import "../lib/arrived.mjs";
import "../lib/shared.mjs";
import { performance } from "node:perf_hooks";
import { self } from "@cldmv/slothlet/runtime";

// The file's own top-level code, run while the load it is evaluated in is still going: what the vault read gave.
let topLevelRead;
try {
	topLevelRead = self.vault.get();
} catch (error) {
	topLevelRead = error?.code ?? String(error?.message ?? error);
}

const jobs = [];
// An ordinary timer, started at the file's top level, which runs what the file queues on it.
const timer = setInterval(() => jobs.shift()?.(), 1);
timer.unref?.();

const fileJobs = [];
// A timer whose callback is an async function: what it runs past the callback's first `await` is the continuation the
// engine began, and the read is the file's own top-level code.
const fileTimer = setInterval(async () => {
	await 0;
	const job = fileJobs.shift();
	if (!job) return;
	try {
		job.resolve(self.vault.get());
	} catch (error) {
		job.resolve(error?.code ?? String(error?.message ?? error));
	}
}, 1);
fileTimer.unref?.();

// A promise continuation the file starts at its top level: what the vault read it runs gave.
let promiseRead;
Promise.resolve().then(() => {
	try {
		promiseRead = self.vault.get();
	} catch (error) {
		promiseRead = error?.code ?? String(error?.message ?? error);
	}
});

// An async function the file starts at its top level: what the vault read it runs past its first `await` gave.
let asyncFnRead;
(async () => {
	await 0;
	try {
		asyncFnRead = self.vault.get();
	} catch (error) {
		asyncFnRead = error?.code ?? String(error?.message ?? error);
	}
})();

/**
 * What the vault read at the file's top level gave, during the load it was evaluated in.
 * @returns {string} What the vault holds, or the code of the error the read threw.
 * @example
 * viaTopLevel(); // "SECRET"
 */
export const viaTopLevel = () => topLevelRead;

/**
 * Read the vault from the job the timer runs; the job is written inside this leaf.
 * @returns {Promise<string>} What the vault holds, or the code of the error the read threw.
 * @example
 * await viaTimer(); // "SECRET"
 */
export const viaTimer = () =>
	new Promise((resolve) =>
		jobs.push(() => {
			try {
				resolve(self.vault.get());
			} catch (error) {
				resolve(error?.code ?? String(error?.message ?? error));
			}
		})
	);

/**
 * Read the vault from the async timer's own code, past its first `await`.
 * @returns {Promise<string>} What the vault holds, or the code of the error the read threw.
 * @example
 * await viaTimerFile(); // "SECRET"
 */
export const viaTimerFile = () => new Promise((resolve) => fileJobs.push({ resolve }));

/**
 * What the vault read the promise continuation ran gave.
 * @returns {string} What the vault holds, or the code of the error the read threw.
 * @example
 * viaPromise(); // "SECRET"
 */
export const viaPromise = () => promiseRead;

/**
 * What the vault read the async function started at the file's top level ran, past its first `await`, gave.
 * @returns {string} What the vault holds, or the code of the error the read threw.
 * @example
 * viaAsyncFn(); // "SECRET"
 */
export const viaAsyncFn = () => asyncFnRead;

/**
 * A leaf of the file, for the host to reach the file by.
 * @returns {string} A fixed answer.
 */
export const ping = () => "pong";

/**
 * Run `count` vault reads from the job the timer runs and resolve with the milliseconds they took, so the cost of an
 * api call made by the timer's callback is measured where it is made — inside the timer's own continuation.
 * @param {number} [count=200] How many reads to run in the one job.
 * @returns {Promise<number>} The elapsed milliseconds the reads took.
 */
export const perfTimer = (count = 200) =>
	new Promise((resolve) =>
		jobs.push(() => {
			const start = performance.now();
			for (let index = 0; index < count; index++) {
				try {
					self.vault.get();
				} catch {
					// What the read answers is not what this measures.
				}
			}
			resolve(performance.now() - start);
		})
	);
