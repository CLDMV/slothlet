/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/performance/json-run-view.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-08:00 (1797235200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Benchmark: what `JSON.stringify` of a node costs inside a `run()` against outside one (#1367), for a node the run has
 * not touched, a node the run wrote a member of, and trees of 1000, 15000 and 30000 members. It asserts nothing: the
 * suite counts the member reads the walk makes (`tests/vitests/suites/run/json-run-view-walk.test.vitest.mjs`); this
 * shows what they cost in time.
 *
 * Run: `node --conditions=slothlet-dev tests/performance/json-run-view.mjs`
 */

import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_run_json_walk/api");
const BIG = resolve("api_tests/api_test_run_json_walk_wide/api");
const NODES = [
	["big", BASE],
	["wide", BIG],
	["flat", BIG]
];

for (const runtime of ["async", "live"]) {
	const apis = new Map();
	const instance = async (base) => {
		if (!apis.has(base)) apis.set(base, await slothlet({ base, mode: "eager", runtime, silent: true }));
		return apis.get(base);
	};
	const table = {};
	// The module's own code reads the node through `self`, as the rows do: `api.user.bench` serializes it a few times.
	for (const [name, base] of NODES) {
		const api = await instance(base);
		const outside = Math.round(await api.user.bench(name));
		const untouched = Math.round(
			await api.slothlet.context.run({}, async () => {
				await api.user.put("other", "p", 1);
				return api.user.bench(name);
			})
		);
		const written = Math.round(
			await api.slothlet.context.run({}, async () => {
				await api.user.put(name, "added", 1);
				return api.user.bench(name);
			})
		);
		table[name] = { outside, "in a run, untouched": untouched, "in a run, written": written };
	}
	console.log(`${runtime} / eager`);
	console.table(table);
	for (const api of apis.values()) await api.shutdown();
}
