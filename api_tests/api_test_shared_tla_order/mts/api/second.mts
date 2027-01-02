/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shared_tla_order/mts/api/second.mts
 *	@Date: 2026-12-11T22:20:00-08:00 (1797056400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T05:44:04-08:00 (1797083044)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The importing file, in TypeScript: it imports `lib/shared.mjs` and starts timers at its top level that read the vault
 * (docs/PERMISSIONS.md, "File-level code has its own permission path").
 * @module api_test_shared_tla_order.mts.api.second
 */
import "../../lib/arrived.mjs";
import "../../lib/shared.mjs";
import { order } from "../../lib/order.mjs";
import { self } from "@cldmv/slothlet/runtime";

order.push("importer evaluated");

const jobs: Array<() => void> = [];
// An ordinary timer, started at the file's top level, which runs what the file queues on it.
const timer = setInterval(() => jobs.shift()?.(), 1);
timer.unref?.();

const syncJobs: Array<(value: string) => void> = [];
// A timer whose callback reads the vault itself, in the callback's synchronous run.
const syncTimer = setInterval(() => {
	const job = syncJobs.shift();
	if (!job) return;
	try {
		job(self.vault.get());
	} catch (error) {
		job(error?.code ?? String(error?.message ?? error));
	}
}, 1);
syncTimer.unref?.();

const asyncJobs: Array<(value: string) => void> = [];
// A timer whose callback reads the vault past its first `await`.
const asyncTimer = setInterval(async () => {
	await 0;
	const job = asyncJobs.shift();
	if (!job) return;
	try {
		job(self.vault.get());
	} catch (error) {
		job(error?.code ?? String(error?.message ?? error));
	}
}, 1);
asyncTimer.unref?.();

/**
 * Read the vault from the job the plain timer runs; the job is written inside this leaf.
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
export const viaTimerSync = (): Promise<string> => new Promise((resolve) => syncJobs.push(resolve));

/**
 * Read the vault from the async timer's own code, past its callback's first `await`.
 * @returns {Promise<string>} What the vault holds, or the code of the error the read threw.
 * @example
 * await viaTimerAsync(); // "SECRET"
 */
export const viaTimerAsync = (): Promise<string> => new Promise((resolve) => asyncJobs.push(resolve));
