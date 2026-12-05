/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_run_front_kept/kept.mjs
 *	@Date: 2026-12-01T21:56:50-08:00 (1796191010)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T03:53:58-08:00 (1796212438)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Load an instance, read a front of its `Map` in a run that has a tree of its own, shut the instance
 * down and drop it, keeping only what the scenario says, then collect garbage: prints "collected" when the instance
 * is gone, "kept" when something still holds it, "skipped" when `gc()` is unavailable — each followed by what the
 * kept value answers, when one is kept (#981). Run with `--expose-gc`; the arguments are the runtime, the mode, the
 * isolation and the scenario (`front` keeps the front, `plain` keeps the `Map` the host read outside the run, `none`
 * keeps nothing).
 * @module api_tests/api_test_run_front_kept/kept
 */
import path from "node:path";
import { writeSync } from "node:fs";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const [runtime = "async", mode = "eager", isolation = "full", scenario = "front"] = process.argv.slice(2);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const EXTRA = path.resolve(HERE, "../api_test_run_write_copies_extra/api");

if (typeof globalThis.gc !== "function") {
	// Written synchronously: a `process.exit` after a `console.log` can cut a piped line short.
	writeSync(1, "skipped\n");
	process.exit(0);
}

const reference = { weak: null };
let kept = null;
await (async () => {
	const api = await slothlet({ base: path.join(HERE, "api"), runtime, mode, silent: true, scope: { isolation } });
	await api.slothlet.context.run({}, async () => {
		await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
		if (scenario !== "plain" && scenario !== "none") kept = api.data.map;
		return null;
	});
	if (scenario === "plain") kept = api.data.map;
	// A replacement at the front's path the front never read since: what a front kept past the instance's end answers
	// is what its path held at the end, whatever was replaced there unread.
	if (scenario === "replacedShutdown" || scenario === "replacedDrop") api.data.map = new Map([["b", 2]]);
	reference.weak = new WeakRef(api);
	if (scenario !== "dropNoShutdown" && scenario !== "replacedDrop") await api.slothlet.shutdown();
	// The host keeps the front (or the plain map) where the instance is dropped.
	if (kept !== null) globalThis.keptValue = kept;
})();
for (let round = 0; round < 30; round++) {
	await new Promise((resolve) => setTimeout(resolve, 20));
	globalThis.gc();
	// `deref()` keeps its target until the job ends, so it is read after the collection, never before it.
	if (reference.weak.deref() === undefined) break;
}
const state = reference.weak.deref() === undefined ? "collected" : "kept";
if (kept === null) {
	writeSync(1, state + "\n");
} else {
	const attempt = (read) => {
		try {
			return read();
		} catch (error) {
			return "THREW " + error.constructor.name;
		}
	};
	writeSync(
		1,
		state +
			" " +
			JSON.stringify({
				get: attempt(() => kept.get("a")),
				size: attempt(() => kept.size),
				keys: attempt(() => [...kept.keys()].join(","))
			}) +
			"\n"
	);
}
process.exit(0);
