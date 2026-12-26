/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2051_deep_recursion/api/timer.mjs
 *	@Date: 2026-12-23T20:00:08-08:00 (1798084808)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T10:47:13-08:00 (1798224433)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file whose load sets a timer: the timer's callback reads the deep node with Node's own deep
 * equality, by itself and running a planted closure, so the reads land past the window in the load's flow (#2051).
 */
import { isDeepStrictEqual } from "node:util";
import { self } from "@cldmv/slothlet/runtime";

/** A plain twin of `deep.d300`, built in this module. */
const TWIN = (() => {
	let nested = { leaf: 1 };
	for (let index = 0; index < 300; index++) nested = { n: nested };
	return nested;
})();

/**
 * Run a check and report its outcome.
 * @param {function(): *} check - The check.
 * @returns {*} What it returned, or the code of what it threw.
 */
function attempt(check) {
	try {
		return check();
	} catch (error) {
		return error?.code ?? error?.name ?? String(error);
	}
}

/**
 * Whether the deep node is composed and reachable: eager composition can still be running when the load timer fires,
 * before `deep` exists, and a comparison then answers a `TypeError` instead of its own answer. Bounded, so a context
 * that never sees the node gives up instead of spinning for the life of the worker.
 * @returns {boolean} Whether the node is there.
 */
function deepReady() {
	try {
		return self.deep?.d300 !== undefined;
	} catch {
		return false;
	}
}

/** This instance's queued job, as the global name of a planted closure, or null. Kept here, not on a global: each
 * instance's load gets its own copy of this module, so one instance's timer never runs another's job. */
let job = null;

/** How many times the load timer waited for the deep node before it gave up. */
let readinessTicks = 0;

/** This instance's timer answers, kept here for the same reason the job is: the timer of an instance that was shut
 * down while its wait was still running must not answer for the instance the host is reading now. An answer not yet
 * given is `undefined`, which is what the host's wait reads as still waiting. */
const result = { own: undefined, other: undefined };

/** The host's wait for the timer's own comparison: it resolves with the answer the moment the timer gives it, so a
 * row waiting on the answer waits for the event itself, never on a bounded poll of a time. Kept here like the
 * answers: one instance's timer resolves its own wait only. */
let settleOwn = null;
const ownAnswer = new Promise((resolve) => {
	settleOwn = resolve;
});

setTimeout(function own() {
	if (!deepReady()) {
		if (readinessTicks++ > 300) settleOwn((result.own = "unready"));
		else return setTimeout(own, 10);
	} else settleOwn((result.own = attempt(() => isDeepStrictEqual(self.deep.d300, TWIN))));
	let ticks = 0;
	const wait = () =>
		setTimeout(() => {
			if (job === null) {
				if (ticks > 200) result.other = "timeout";
				else {
					ticks++;
					wait();
				}
				return;
			}
			result.other = attempt(() => globalThis[job]());
		}, 10);
	wait();
}, 10);

/**
 * Read this instance's timer answers: `own`, the timer's own comparison, and `other`, what the queued closure answered.
 * @returns {{own: *, other: *}} The answers so far, undefined where the timer has not answered yet.
 */
export const results = () => ({ own: result.own, other: result.other });

/**
 * Wait for this instance's timer to answer its own comparison: the promise resolves with the answer the moment the
 * timer gives it, so the host waits for the event itself and never on a poll of a time.
 * @returns {Promise<*>} The answer, once the timer has given it.
 */
export const ownDone = () => ownAnswer;

/**
 * Queue a job for this instance's timer to run: the global name of a closure another module planted. Kept on this
 * module's own copy, so the instance's timer is the only one that runs it.
 * @param {string} name - The global the closure is planted under.
 * @returns {void} Nothing.
 */
export const setJob = (name) => {
	job = name;
};

/**
 * A leaf of the file, for the host to reach the file by.
 * @returns {string} A fixed answer.
 */
export const ping = () => "pong";
