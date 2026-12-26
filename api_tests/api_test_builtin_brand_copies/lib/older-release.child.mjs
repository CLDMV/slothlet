/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_builtin_brand_copies/lib/older-release.child.mjs
 *	@Date: 2026-11-30T21:21:14-08:00 (1796102474)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:33:27-08:00 (1796103207)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Child process of the older-copy suite: a published 3.x copy next to the current copy, in either load
 * order; the 3.x instance's node read, crossing `forEach` and run are recorded at each phase.
 *
 * @description
 * Argument: `{ older, fixtureOlder, fixtureA, mode, runtime, order }`; `order` is `"older-first"` or `"current-first"`.
 * Prints one result line.
 * @module api_test_builtin_brand_copies/lib/older-release.child
 */

import { snapshot, state, mount, mountKeeping, finish, args, attempt, plainAnswers } from "./probe.mjs";

const { older, fixtureOlder, fixtureA, mode, runtime, order } = args();
const taken = snapshot();
const plain = await plainAnswers(fixtureOlder);
const phases = {};

/**
 * What the 3.x instance answers now.
 * @param {object} api - The 3.x api.
 * @returns {Promise<object>} The answers.
 */
async function check(api) {
	const failed = olderReaderError ? { error: `reader not mounted (${olderReaderError})` } : null;
	return {
		get: await attempt(() => api.owner.map.get("a")),
		forEach: failed ?? (await api.reader.crossForEach()),
		run: failed ?? (await attempt(() => api.slothlet.context.run({ phase: "run" }, () => api.reader.memberGet()))),
		state: state(taken)
	};
}

let olderApi;
let olderReaderError = null;
let current = [];
const loadOlder = async () => {
	const Older = (await import(older)).default;
	const mounted = await mountKeeping(Older, fixtureOlder, { mode, runtime, ids: false });
	olderApi = mounted.api;
	olderReaderError = mounted.readerError;
};
const loadCurrent = async () => {
	const A = (await import("@cldmv/slothlet")).default;
	current = [await mount(A, fixtureA, { mode, runtime }), await mount(A, fixtureA, { mode, runtime })];
};

if (order === "older-first") {
	await loadOlder();
	phases.alone = await check(olderApi);
	await loadCurrent();
} else {
	await loadCurrent();
	await loadOlder();
}
phases.installed = await check(olderApi);
for (const api of current) await api.slothlet.shutdown();
phases.afterCurrent = await check(olderApi);
{
	const A = (await import("@cldmv/slothlet")).default;
	const again = await mount(A, fixtureA, { mode, runtime });
	phases.secondCycle = await check(olderApi);
	await again.slothlet.shutdown();
}
phases.afterSecondCycle = await check(olderApi);
await olderApi.shutdown();
phases.end = { state: state(taken) };
finish({ plain, phases, readerError: olderReaderError });
