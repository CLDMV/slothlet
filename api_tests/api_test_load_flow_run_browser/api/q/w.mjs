/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_load_flow_run_browser/api/q/w.mjs
 *	@Date: 2026-12-19T21:00:16-08:00 (1797742816)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T21:08:05-08:00 (1797743285)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * A file whose top level waits at a gate the host opens, then calls `secret.get` through the host's code 1100 frames
 * deep, and logs the answer or the refusal's code and the caller it names.
 */

const held = globalThis.__slothletLoadFlowRun;
held.parked();
await held.gate;
let answer;
try {
	answer = await held.deep(1100);
} catch (error) {
	const named = /caller '([^']*)'/.exec(String(error?.message))?.[1] ?? null;
	answer = `${error?.code ?? String(error)}:${named}`;
}
held.log.push(answer);

/**
 * A leaf, so the file is part of the api.
 * @returns {boolean} True.
 */
export function f() {
	return true;
}
