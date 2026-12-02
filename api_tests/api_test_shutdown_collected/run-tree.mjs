/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shutdown_collected/run-tree.mjs
 *	@Date: 2026-12-02T00:00:00-08:00 (1796198400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T07:54:38-08:00 (1796226878)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Load an instance, open a `run()` that mounts a module of its own (`api.slothlet.api.add()` inside the
 * run, which gives the run a tree of its own), or have a leaf start a dynamic `import()` of a file with permissions on
 * (review 12 finding A), or have a leaf hand out a promise the engine stamped a starter on and settle it, shut the
 * instance down and drop it, then collect garbage: prints "collected" when the instance's api is gone, "kept" when
 * something still holds it (#1138). Run with `--expose-gc`; the arguments are the runtime, the mode, the isolation and
 * the scenario (`tree`, a run with an `add`, `noTree`, `permImportRun`, a leaf import inside a run, `permImportNoRun`,
 * one outside a run — the last two with permissions on — or `permHandoff`, a leaf's promise the engine stamped a
 * starter on, settled and then kept alive by this file, with permissions on).
 * @module api_tests/api_test_shutdown_collected/run-tree
 */
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import slothlet from "@cldmv/slothlet";

const [runtime = "async", mode = "eager", isolation = "full", scenario = "tree"] = process.argv.slice(2);
const here = path.dirname(fileURLToPath(import.meta.url));
let collected = false;
const registry = new FinalizationRegistry(() => {
	collected = true;
});
// The promises the probe hands out, held for the life of the file: a settled one must keep no starter, and so hold no
// instance (see `permHandoff`).
const kept = [];
await (async () => {
	const api = await slothlet({
		base: path.join(here, "api"),
		runtime,
		mode,
		silent: true,
		scope: { isolation },
		...(scenario.startsWith("perm") ? { permissions: { policy: "allow", rules: [] } } : undefined)
	});
	await api.calls.ping();
	const target = pathToFileURL(path.join(here, "imported.mjs")).href;
	if (scenario === "permImportRun") await api.slothlet.context.run({}, async () => void (await api.probe.imp(target)));
	else if (scenario === "permImportNoRun") await api.probe.imp(target);
	else if (scenario === "permHandoff") {
		api.probe.handoff();
		kept.push(globalThis.__handoffPromise);
		await api.probe.settleHandoff();
	} else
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
