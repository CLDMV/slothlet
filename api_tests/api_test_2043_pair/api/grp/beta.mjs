/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2043_pair/api/grp/beta.mjs
 *	@Date: 2026-12-22T12:25:31-08:00 (1797971131)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T17:04:25-08:00 (1797987865)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file of a lazy folder that waits on `lib/hold.mjs`. The file at the root and its mounted copy both
 * wait on that one module, so their loads are pending together, and the one evaluated second runs its top level in
 * the flow of the other's load. It imports `lib/mark.mjs` right after the held module, so a mark from a copy shows that
 * copy is waiting on it. Its top level starts a timer, and `viaTimer` reads the vault from the timer's job.
 * @module api_test_2043_pair.api.grp.beta
 */
import "../../lib/hold.mjs";
import "../../lib/mark.mjs";
import { self } from "@cldmv/slothlet/runtime";

const jobs = [];
const timer = setInterval(() => jobs.shift()?.(), 1);
timer.unref?.();

/**
 * Read the vault from the job the file's timer runs.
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
