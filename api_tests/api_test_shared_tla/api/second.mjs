/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shared_tla/api/second.mjs
 *	@Date: 2026-12-06T00:00:00-08:00 (1796544000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T21:28:16-08:00 (1797053296)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The api file that waits on `lib/shared.mjs`, which `first.mjs` started loading. Its top level runs when
 * the shared module is ready, and starts timers there; what the timers run is the file's own module's
 * (docs/PERMISSIONS.md, "Code a file starts while it loads"). One timer runs its jobs through a plain callback, one
 * through an async one: what that one runs past its first `await` is the continuation the engine began, and is held to
 * the load's module as well, where nothing on the stack says whose it is. Both timers read the vault in their own
 * bodies too, the plain one in its callback's synchronous run.
 * @module api_test_shared_tla.api.second
 */
import "../lib/arrived.mjs";
import "../lib/shared.mjs";
import { self } from "@cldmv/slothlet/runtime";

const jobs = [];
// An ordinary timer, started at the file's top level, which runs what the file queues on it.
const timer = setInterval(() => jobs.shift()?.(), 1);
timer.unref?.();

const asyncJobs = [];
// A timer whose callback is an async function: what it runs past the callback's first `await` runs in the continuation
// the engine began.
const asyncTimer = setInterval(async () => {
	await 0;
	asyncJobs.shift()?.();
}, 1);
asyncTimer.unref?.();

const fileJobs = [];
// The same timer's callback reads the vault itself, past its first `await`: the access is the file's own top-level code.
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

const syncFileJobs = [];
// A timer whose callback reads the vault itself: the access is the file's own top-level code, in the callback's
// synchronous run.
const syncFileTimer = setInterval(() => {
	const job = syncFileJobs.shift();
	if (!job) return;
	try {
		job.resolve(self.vault.get());
	} catch (error) {
		job.resolve(error?.code ?? String(error?.message ?? error));
	}
}, 1);
syncFileTimer.unref?.();

/**
 * Read the vault from the job the plain timer runs; the job is written inside this leaf.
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
 * Read the vault from the job the async timer runs; the job is written inside this leaf.
 * @returns {Promise<string>} What the vault holds, or the code of the error the read threw.
 * @example
 * await viaTimerAsync(); // "SECRET"
 */
export const viaTimerAsync = () =>
	new Promise((resolve) =>
		asyncJobs.push(() => {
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

const asyncFnJobs = [];
// A timer whose callback is an async function expression: what it runs past its first `await` is the continuation the
// engine began, and the access is the file's own top-level code.
const asyncFnTimer = setInterval(async function () {
	await 0;
	const job = asyncFnJobs.shift();
	if (!job) return;
	try {
		job.resolve(self.vault.get());
	} catch (error) {
		job.resolve(error?.code ?? String(error?.message ?? error));
	}
}, 1);
asyncFnTimer.unref?.();

const methodJobs = [];
// A timer whose callback calls an async method of an object literal: what the method runs past its first `await` is
// the continuation the engine began, and the access is the file's own top-level code.
const runner = {
	async run() {
		await 0;
		const job = methodJobs.shift();
		if (!job) return;
		try {
			job.resolve(self.vault.get());
		} catch (error) {
			job.resolve(error?.code ?? String(error?.message ?? error));
		}
	}
};
const methodTimer = setInterval(() => runner.run(), 1);
methodTimer.unref?.();

/**
 * Read the vault from the async function expression's own code, past its first `await`.
 * @returns {Promise<string>} What the vault holds, or the code of the error the read threw.
 * @example
 * await viaTimerAsyncFn(); // "SECRET"
 */
export const viaTimerAsyncFn = () => new Promise((resolve) => asyncFnJobs.push({ resolve }));

/**
 * Read the vault from the async method's own code, past its first `await`.
 * @returns {Promise<string>} What the vault holds, or the code of the error the read threw.
 * @example
 * await viaTimerMethod(); // "SECRET"
 */
export const viaTimerMethod = () => new Promise((resolve) => methodJobs.push({ resolve }));

/**
 * Read the vault from the plain timer's own code, in its callback's synchronous run.
 * @returns {Promise<string>} What the vault holds, or the code of the error the read threw.
 * @example
 * await viaTimerSync(); // "SECRET"
 */
export const viaTimerSync = () => new Promise((resolve) => syncFileJobs.push({ resolve }));

/**
 * A leaf of the file, for the host to reach the file by.
 * @returns {string} A fixed answer.
 */
export const ping = () => "pong";
