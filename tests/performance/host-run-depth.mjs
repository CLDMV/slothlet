/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/performance/host-run-depth.mjs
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
 * Benchmark: what it costs to tell module code deep in a function of its own file from the leaf that called it, when the host
 * reads an object a module handed out. The module's getter calls a function of its file that is no export `depth` times, and
 * the innermost one reads `"v" in self`. Prints the time and the frames the walk visited for each depth, outside a run and in a
 * `run()`, on both runtimes, eager and lazy. It asserts nothing: the suite compares the frames visited (see
 * `tests/vitests/suites/permissions/self-in-host-run.test.vitest.mjs`); this shows what that costs in time.
 *
 * Run: `node --conditions=slothlet-dev tests/performance/host-run-depth.mjs`
 */

import { performance } from "node:perf_hooks";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { frameWalkCount } from "#handlers/frame-placement";

const BASE = resolve("api_tests/api_test_self_in_host_run_depth");
const DEPTHS = [0, 16, 32, 64, 128, 256];
const READS = 20;

for (const runtime of ["async", "live"]) {
	for (const mode of ["eager", "lazy"]) {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules: [] } });
		for (const where of ["outside a run", "in a run"]) {
			const row = {};
			for (const depth of DEPTHS) {
				const measure = async () => {
					const object = await api.r.act.make(depth);
					void object.x;
					const steps = frameWalkCount();
					const started = performance.now();
					for (let index = 0; index < READS; index++) void object.x;
					return { micros: Math.round(((performance.now() - started) * 1000) / READS), steps: (frameWalkCount() - steps) / READS };
				};
				row[depth] = where === "in a run" ? await api.slothlet.context.run({}, measure) : await measure();
			}
			console.log(`${runtime} / ${mode} / ${where}`);
			console.table(row);
		}
		await api.slothlet.shutdown();
	}
}
