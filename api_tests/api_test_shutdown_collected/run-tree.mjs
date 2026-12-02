/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shutdown_collected/run-tree.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T02:47:07-08:00 (1796208427)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Load an instance, open a `run()` that mounts a module of its own (`api.slothlet.api.add()` inside the
 * run, which gives the run a tree of its own), shut the instance down and drop it, then collect garbage: prints
 * "collected" when the instance's api is gone, "kept" when something still holds it (#1138). Run with `--expose-gc`;
 * the arguments are the runtime, the mode, the isolation and the scenario (`tree`, a run with an `add`, or `noTree`).
 * @module api_tests/api_test_shutdown_collected/run-tree
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const [runtime = "async", mode = "eager", isolation = "full", scenario = "tree"] = process.argv.slice(2);
const here = path.dirname(fileURLToPath(import.meta.url));
let collected = false;
const registry = new FinalizationRegistry(() => {
	collected = true;
});
await (async () => {
	const api = await slothlet({ base: path.join(here, "api"), runtime, mode, silent: true, scope: { isolation } });
	await api.calls.ping();
	await api.slothlet.context.run({}, async () => {
		if (scenario === "tree")
			await api.slothlet.api.add("extra", path.resolve(here, "../api_test_run_write_copies_extra/api"), { id: "extra" });
		return null;
	});
	registry.register(api, "api");
	await api.shutdown();
})();
for (let round = 0; round < 30 && !collected; round++) {
	globalThis.gc();
	await new Promise((resolve) => setTimeout(resolve, 20));
}
console.log(collected ? "collected" : "kept");
process.exit(0);
