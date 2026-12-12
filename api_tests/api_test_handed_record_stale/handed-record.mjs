/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_handed_record_stale/handed-record.mjs
 *	@Date: 2026-12-03T00:00:00-08:00 (1796284800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-03T00:00:00-08:00 (1796284800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Hand a module's returned object to another module while the record of which module handed it to the
 * host is live, then again after that module has been reloaded or removed: prints what the second module makes of the
 * object each time. While the record's module stands, the second module is handed a view of the object. The arguments
 * are the mode (`eager` or `lazy`) and the operation (`reload` or `remove`). Prints one JSON line. Run with
 * `--expose-gc` (the check drops the records the operations leave behind before the second hand-on).
 * @module api_test_handed_record_stale.handed-record
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const [mode = "eager", operation = "reload"] = process.argv.slice(2);
const here = path.dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

if (typeof globalThis.gc !== "function") {
	console.log(JSON.stringify({ skipped: true }));
	process.exit(0);
}

const out = {};
const api = await slothlet({
	base: path.join(here, "api"),
	mode,
	silent: true,
	permissions: { rules: [{ caller: "second.**", target: "first.**", effect: "deny" }] }
});
await api.slothlet.api.add("first", path.join(here, "first"));
await api.slothlet.api.add("second", path.join(here, "second"));

const made = await api.first.make();
out.before = await api.second.take(made);

if (operation === "reload") await api.slothlet.api.reload("first");
else await api.slothlet.api.remove("first");

for (let round = 0; round < 40; round++) {
	globalThis.gc();
	await sleep(20);
}

out.after = await api.second.take(made);
console.log(JSON.stringify(out));
process.exit(0);
