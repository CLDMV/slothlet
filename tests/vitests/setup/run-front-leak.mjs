/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/run-front-leak.mjs
 *	@Date: 2026-12-02T07:30:00-08:00 (1796225400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T18:29:53-08:00 (1796264993)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Make fronts in many runs that each have a tree of its own, drop every one when its run ends, keep the
 * instance alive, then collect garbage: prints how many of the dropped fronts were collected (#981). Run with
 * `--expose-gc`; the arguments are the runtime, the mode, the isolation and the number of runs. A front the host
 * dropped must be collected while its instance lives — the instance's registry of its fronts holds each front through
 * a `WeakRef`, pruned by a `FinalizationRegistry`, so nothing of the entry keeps the front or the run's copy alive.
 * @module tests/vitests/setup/run-front-leak
 */
import path from "node:path";
import { writeSync } from "node:fs";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const [runtime = "async", mode = "eager", isolation = "full", runsArg] = process.argv.slice(2);
const runs = Number(runsArg ?? 60);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const API_TESTS = path.resolve(HERE, "../../../api_tests");
const EXTRA = path.resolve(API_TESTS, "api_test_run_write_copies_extra/api");

if (typeof globalThis.gc !== "function") {
	// Written synchronously: a `process.exit` after a `console.log` can cut a piped line short.
	writeSync(1, "skipped\n");
	process.exit(0);
}

let n = 0;
const api = await slothlet({
	base: path.resolve(API_TESTS, "api_test_run_front_kept/api"),
	runtime,
	mode,
	silent: true,
	scope: { isolation }
});
let collected = 0;
const registry = new FinalizationRegistry(() => {
	collected++;
});
const settle = async () => {
	for (let round = 0; round < 12; round++) {
		globalThis.gc();
		await new Promise((resolve) => setTimeout(resolve, 10));
	}
};
await settle();
for (let index = 0; index < runs; index++) {
	await api.slothlet.context.run({}, async () => {
		await api.slothlet.api.add("extra" + n++, EXTRA, { id: "extra" });
		const map = api.data.map;
		map.has("a");
		const held = api.data.holder.get("o");
		held.x;
		registry.register(map, "map");
		registry.register(held, "held");
		return null;
	});
}
await settle();
writeSync(1, JSON.stringify({ runs, registered: runs * 2, collected }) + "\n");
process.exit(0);
