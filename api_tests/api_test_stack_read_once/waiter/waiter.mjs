/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_stack_read_once/waiter/waiter.mjs
 *	@Date: 2026-12-08T00:00:00-08:00 (1796716800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T05:54:44-08:00 (1796738084)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A leaf whose call the host holds open, so another call is suspended while the host
 * works, and which resumes to read its own caller and call another leaf.
 *
 * @module api_test_stack_read_once.waiter
 */
import { self } from "@cldmv/slothlet/runtime";

/**
 * The gate's release, set when a waiter arms it.
 * @type {Function|null}
 */
let gate = null;

/**
 * A call the host holds open: the promise stays pending until `release()` runs.
 * @returns {Promise<string>} Settles with "done".
 */
export const wait = () => new Promise((resolve) => (gate = resolve));

/**
 * Release the armed gate.
 * @returns {string} What the gate handed back.
 */
export const release = () => gate?.("done");

/**
 * A call that suspends inside the module: it waits on the gate past an `await`, then reads its own
 * caller and calls another leaf, so the answers it gives after resuming are pinned.
 * @returns {Promise<{caller: object|null, add: number}>} The caller it saw and the other leaf's answer.
 */
export async function resumeProbe() {
	await new Promise((resolve) => (gate = resolve));
	return { caller: self.slothlet.metadata.caller(), add: await self.math.add(2, 3) };
}
