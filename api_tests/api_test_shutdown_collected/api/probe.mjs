/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shutdown_collected/api/probe.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T07:54:37-08:00 (1796226877)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Leaves for the shutdown-collection probe: one starts a dynamic `import()` of the file it is handed,
 * another makes a promise inside its own call and hands it out (so a probe can keep a promise the engine stamped a
 * starter on alive past the shutdown), and both answer what the instance keeps after shutdown (#1138, review 12
 * finding A).
 * @module api_test_shutdown_collected.probe
 */

/**
 * Loads the file the URL names and answers its `v` export.
 * @param {string} url - The file to import.
 * @returns {Promise<string>} The file's `v` export.
 */
export async function imp(url) {
	const m = await import(url);
	return m.v;
}

/**
 * What settles the promise `handoff()` handed out, so another call can settle it.
 * @type {((value: string) => void)|null}
 */
let resolveHandoff = null;

/**
 * Makes a promise inside the call, synchronously — while the call runs, so the engine stamps the call's record on it
 * as the flow's starter (with permissions on) — and parks it on `globalThis`, where the probe file reads it: the call's
 * own answer arrives wrapped, and a probe that kept the wrapper would test what the wrapper holds, not what the
 * promise's record holds. A probe keeps the promise alive across the shutdown to check that one that has settled keeps
 * no starter, and so holds no instance.
 * @returns {Promise<string>} The promise, unsettled until `settleHandoff()` is called.
 */
export function handoff() {
	const promise = new Promise((resolve) => {
		resolveHandoff = resolve;
	});
	globalThis.__handoffPromise = promise;
	return promise;
}

/**
 * Settles the promise `handoff()` handed out.
 * @returns {void}
 */
export function settleHandoff() {
	resolveHandoff("handed");
	resolveHandoff = null;
}
