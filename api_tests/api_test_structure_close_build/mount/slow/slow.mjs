/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_structure_close_build/mount/slow/slow.mjs
 *	@Date: 2026-12-12T13:19:39-08:00 (1797110379)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T13:19:39-08:00 (1797110379)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file whose top-level code tries to close a folder of the host's api (the gate carries it), then waits for the test to let it finish.
 * @module api_test_structure_close_build.slow
 */

const gate = globalThis.__structureCloseGate;
if (gate) {
	try {
		Object.freeze(gate.api.folder);
		gate.top.push("ok");
	} catch (error) {
		gate.top.push(error.code ?? `${error.constructor.name}: ${error.message}`);
	}
	gate.reach();
	await gate.promise;
}

/**
 * @returns {string} Ping.
 */
export function ping() {
	return "ping";
}

export const kind = "slow";
