/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shared_tla_ts/api/second.mts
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
 * @fileoverview The TypeScript form of the api file that waits on `lib/shared.mjs`, which `first.mjs` started loading.
 * Its code runs from the compiled copy the loader writes, so no file of its leaves is the file its frames name: the
 * source of those frames cannot be read, and what its timers run is held to the load's module as well
 * (docs/PERMISSIONS.md, "Code a file starts while it loads").
 * @module api_test_shared_tla_ts.api.second
 */
import "../lib/arrived.mjs";
import "../lib/shared.mjs";
import { self } from "@cldmv/slothlet/runtime";

const jobs: Array<() => void> = [];
// An ordinary timer, started at the file's top level, which runs what the file queues on it.
const timer = setInterval(() => jobs.shift()?.(), 1);
timer.unref?.();

const syncFileJobs: Array<{ resolve: (value: string) => void }> = [];
// A timer whose callback reads the vault itself, in the callback's synchronous run: the access is the file's own
// top-level code.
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
 * Read the vault from the job the timer runs; the job is written inside this leaf.
 * @returns {Promise<string>} What the vault holds, or the code of the error the read threw.
 * @example
 * await viaTimer(); // "SECRET"
 */
export const viaTimer = (): Promise<string> =>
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
 * Read the vault from the timer's own code, in its callback's synchronous run.
 * @returns {Promise<string>} What the vault holds, or the code of the error the read threw.
 * @example
 * await viaTimerSync(); // "SECRET"
 */
export const viaTimerSync = (): Promise<string> => new Promise((resolve) => syncFileJobs.push({ resolve }));

/**
 * A leaf of the file, for the host to reach the file by.
 * @returns {string} A fixed answer.
 */
export const ping = (): string => "pong";
