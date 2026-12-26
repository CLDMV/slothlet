/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_shutdown_collected_denial/denial-collected.mjs
 *	@Date: 2026-12-02T23:45:38-08:00 (1796283938)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T23:51:21-08:00 (1796284281)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Load an instance whose leaf catches a permission-denied call and then makes a second api operation in
 * the same flow, shut it down and drop it, then collect garbage: prints whether the instance was collected (#1144).
 * The leaf's answer — the object its flow built — is kept by this file the way a caller keeps it, since the checks
 * read what the leaf answered. The arguments are the runtime, the mode, the isolation and the scenario
 * (`caughtThenCall` — the kept case — plus the controls `caughtOnly`, `callOnly` and `caughtThenRead`); the fifth
 * argument is `perm=off` for the no-permissions control. Prints one JSON line: what the leaf read and the collection
 * verdict. Run with `--expose-gc`.
 * @module api_test_shutdown_collected_denial.denial-collected
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const [runtime = "async", mode = "eager", isolation = "full", scenario = "caughtThenCall", permArg = "perm=on"] = process.argv.slice(2);
const perm = permArg.endsWith("=on");
const here = path.dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

if (typeof globalThis.gc !== "function") {
	console.log(JSON.stringify({ skipped: true }));
	process.exit(0);
}

const out = {};
const refs = {};
const make = () =>
	slothlet({
		base: path.join(here, "api"),
		runtime,
		mode,
		silent: true,
		scope: { isolation },
		// The rule that makes a leaf's `self.secret.peek()` permission-denied.
		...(perm ? { permissions: { rules: [{ caller: "flow.**", target: "secret.**", effect: "deny" }] } } : {})
	});

await (async () => {
	const api = await make();
	await api.calls.ping();
	out.r = await api.flow[scenario]();
	refs.a = new WeakRef(api);
	await api.shutdown();
})();

for (let round = 0; round < 40; round++) {
	await sleep(20);
	globalThis.gc();
	if (refs.a && !refs.a.deref()) break;
}
out.a = refs.a.deref() ? "kept" : "collected";
console.log(JSON.stringify(out));
process.exit(0);
