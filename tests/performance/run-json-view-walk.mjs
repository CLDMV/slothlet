/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/performance/run-json-view-walk.mjs
 *	@Date: 2026-12-20T05:00:40-08:00 (1797771640)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T05:08:49-08:00 (1797772129)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * Benchmark: what it costs to serialize a node inside a run, when the run changed nothing at it and when it wrote at
 * it, against serializing the same node outside the run. The node is the fixture's object of a thousand members; the
 * written case adds one member to it in the run. Prints the microseconds one serialization takes, best of the fixture's
 * batches, on both runtimes, eager and lazy. It asserts nothing: the reads the walk makes are tested in exact counts in
 * `tests/vitests/suites/run/json-run-view-walk.test.vitest.mjs`; this shows what that walk costs in time.
 *
 * Run: `node --conditions=slothlet-dev tests/performance/run-json-view-walk.mjs`
 */

import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_run_json_walk/api");

for (const runtime of ["async", "live"]) {
	for (const mode of ["eager", "lazy"]) {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true });
		const outside = await api.user.bench("big");
		const untouched = await api.slothlet.context.run({}, async () => {
			// A write elsewhere leaves the node as it was.
			await api.user.put("other", "p", 1);
			return api.user.bench("big");
		});
		const written = await api.slothlet.context.run({}, async () => {
			await api.user.put("big", "w", 1);
			return api.user.bench("big");
		});
		const ratio = (value) => (value / outside).toFixed(2);
		console.log(
			`${mode} / ${runtime}: outside ${outside.toFixed(1)}us, untouched in a run ${untouched.toFixed(1)}us (${ratio(untouched)}x), written at in a run ${written.toFixed(1)}us (${ratio(written)}x)`
		);
		await api.shutdown();
	}
}
