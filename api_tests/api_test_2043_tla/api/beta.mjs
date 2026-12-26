/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2043_tla/api/beta.mjs
 *	@Date: 2026-12-22T08:17:34-08:00 (1797956254)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T11:46:15-08:00 (1797968775)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The api file that waits on `lib/shared.mjs`, which `alpha.mjs` started loading. Its top level runs when
 * the shared module is ready, inside that file's load, and its own evaluation starts everything the file runs later:
 * the reads at its top level, a timer's queued job, the async timer's own code past its first `await`, the
 * continuation of a promise it resolves after the load, the continuation of an async function it starts there, a
 * listener on the bus, and a dynamic `import()` of `lib/shared2.mjs`, whose load `gamma.mjs` waits on. With
 * `caller.provenance` off each of these still runs as the file's own module (docs/PERMISSIONS.md, "Code a file starts
 * while it loads"); the read at the file's own top level is refused in every config alike, as the file is still loading
 * while it runs and code of a file still loading has no `self`.
 * @module api_test_2043_tla.api.beta
 */
import "../lib/arrived.mjs";
import "../lib/shared.mjs";
import("../lib/shared2.mjs");
import { bus } from "../lib/bus.mjs";
import { self } from "@cldmv/slothlet/runtime";

bus.on("ping", () => {
	try {
		globalThis.__tlaHeard.beta = self.vault.get();
	} catch (error) {
		globalThis.__tlaHeard.beta = error?.code ?? String(error?.message ?? error);
	}
});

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
// engine began, and the read is the file's own top-level code. The read is the continuation's own, not a function it
// calls, so the placement sees it as the continuation and not as code the continuation runs.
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

// A timer made by direct eval at the file's top level, while the file's own load is still pending: the eval'd code is
// the file's own, and its job is the file's own with it.
const evalJobs = [];
const evalTimer = eval("setInterval(() => evalJobs.shift()?.(), 1)");
evalTimer.unref?.();

// A promise the file makes at its top level, resolved after the load by `releaseLater`: what the vault read its
// continuation ran gave.
let release;
const later = new Promise((resolve) => (release = resolve));
const seen = {};
later.then(() => {
	seen.then = tryRead(() => self.vault.get());
});

// An async function the file starts at its top level: what the vault read it runs past its first `await` gave.
(async () => {
	await later;
	seen.asyncFn = tryRead(() => self.vault.get());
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
export const viaTimer = () => new Promise((resolve) => jobs.push(() => resolve(tryRead(() => self.vault.get()))));

/**
 * Read the vault's caller record from the job the timer runs, so the caller the job's read sees is told.
 * @returns {Promise<string>} The caller's path, or the code of the error the read threw.
 * @example
 * await viaTimerWho(); // "beta"
 */
export const viaTimerWho = () => new Promise((resolve) => jobs.push(() => resolve(tryRead(() => self.vault.who()))));

/**
 * Read the vault from the async timer's own code, past its first `await`.
 * @returns {Promise<string>} What the vault holds, or the code of the error the read threw.
 * @example
 * await viaTimerFile(); // "SECRET"
 */
export const viaTimerFile = () => new Promise((resolve) => fileJobs.push({ resolve }));

/**
 * Read the vault from the job the timer the file's top level made by direct eval runs.
 * @returns {Promise<string>} What the vault holds, or the code of the error the read threw.
 * @example
 * await viaEvalTimer(); // "SECRET"
 */
export const viaEvalTimer = () => new Promise((resolve) => evalJobs.push(() => resolve(tryRead(() => self.vault.get()))));

/**
 * Read the vault's caller record from the job the timer the file's top level made by direct eval runs.
 * @returns {Promise<string>} The caller's path, or the code of the error the read threw.
 * @example
 * await viaEvalTimerWho(); // "beta"
 */
export const viaEvalTimerWho = () => new Promise((resolve) => evalJobs.push(() => resolve(tryRead(() => self.vault.who()))));

/**
 * Resolve the promise the file's top level left, and read what its continuation and the async function's continuation
 * ran once it settled.
 * @returns {Promise<{then: string, asyncFn: string}>} What each continuation's vault read gave.
 * @example
 * await releaseLater(); // { then: "SECRET", asyncFn: "SECRET" }
 */
export const releaseLater = async () => {
	release();
	await new Promise((resolve) => setTimeout(resolve, 5));
	return { ...seen };
};

/**
 * A leaf of the file, for the host to reach the file by.
 * @returns {string} A fixed answer.
 */
export const ping = () => "pong";
