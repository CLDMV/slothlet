/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2043_tla/api/sup.mjs
 *	@Date: 2026-12-22T08:18:00-08:00 (1797956280)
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
 * @fileoverview The api file whose load-time timer runs what other files hand it: a queued call of its own, a
 * microtask job of its own, and one job of its own that fires every listener on the bus, so a listener a file
 * registered while it loaded runs inside a job of sup's.
 * @module api_test_2043_tla.api.sup
 */
import { bus } from "../lib/bus.mjs";

globalThis.__tlaQueue ??= [];
globalThis.__tlaHand ??= [];

const fires = [];

const timer = setInterval(() => {
	const job = globalThis.__tlaQueue.shift();
	if (job) {
		try {
			job.resolve(job.fn());
		} catch (error) {
			job.resolve(error?.code ?? String(error?.message ?? error));
		}
	}
	const handed = globalThis.__tlaHand.shift();
	if (handed) queueMicrotask(handed);
	// One job of sup's own firing every listener on the bus.
	const fire = fires.shift();
	if (fire) {
		bus.emit("ping");
		fire({ ...globalThis.__tlaHeard });
	}
}, 1);
timer.unref?.();

/**
 * A leaf of the file, for the host to reach the file by.
 * @returns {string} A fixed answer.
 */
export const ping = () => "pong";

/**
 * Fire the bus from one of the timer's jobs, and read what every listener it runs gave.
 * @returns {Promise<{alpha: string, beta: string}>} What each file's listener read, by the file that registered it.
 * @example
 * await fire(); // { alpha: "SECRET", beta: "SECRET" }
 */
export const fire = () => new Promise((resolve) => fires.push(resolve));
