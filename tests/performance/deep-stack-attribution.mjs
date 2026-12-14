/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/performance/deep-stack-attribution.mjs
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
 * Benchmark: what a read costs when the module's own frame lies `depth` frames below the access (#1481). The module calls a
 * host helper that recurses `depth` frames and then reads `self.vault.secret`, with the permission system on, so the stack is
 * read as far as it takes to place the module's frame. Prints microseconds per read for each depth, both runtimes, eager and
 * lazy. It asserts nothing: run it on a tree before and after a change to the frame reads and compare the two tables.
 *
 * Run: `node --conditions=slothlet-dev tests/performance/deep-stack-attribution.mjs`
 */

import { performance } from "node:perf_hooks";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_deep_stack_cost/api");
const DEPTHS = [0, 50, 200, 1000, 2000, 5000];
const READS = 20;

for (const runtime of ["async", "live"]) {
	for (const mode of ["eager", "lazy"]) {
		const api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules: [] } });
		const row = {};
		for (const depth of DEPTHS) {
			await api.ok.deep(depth);
			const started = performance.now();
			for (let index = 0; index < READS; index++) await api.ok.deep(depth);
			row[depth] = { micros: Math.round(((performance.now() - started) * 1000) / READS) };
		}
		console.log(`${runtime} / ${mode}`);
		console.table(row);
		await api.slothlet.shutdown();
	}
}
