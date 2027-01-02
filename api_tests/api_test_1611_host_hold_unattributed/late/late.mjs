/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1611_host_hold_unattributed/late/late.mjs
 *	@Date: 2026-12-18T20:22:48-08:00 (1797654168)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:33:20-08:00 (1798824800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Fixture (#1480): a module added while a host-started flow runs, whose top level makes a
 * promise that calls another module's leaf once it resumes.
 */
import { self } from "@cldmv/slothlet/runtime";

/** What the deferred call gave, or the code it threw. */
export let outcome = "pending";

/** What the deferred reaction waits on before it calls. */
let release;

/** The promise the top level made, and the one the deferred reaction waits on. */
export const gate = new Promise((resolve) => {
	release = resolve;
});

/** Release the deferred reaction. */
export function go() {
	release();
}

/** The promise whose reaction calls another module's leaf once it is released. */
export const deferred = (async () => {
	await gate;
	try {
		outcome = await self.px.marker();
	} catch (error) {
		outcome = error.code ?? error.message;
	}
})();

/**
 * Await the deferred call's outcome.
 * @returns {Promise<string>} What it gave, or the code of the error it hit.
 */
export function wait() {
	return deferred.then(() => outcome);
}
