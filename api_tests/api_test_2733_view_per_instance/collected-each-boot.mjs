/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2733_view_per_instance/collected-each-boot.mjs
 *	@Date: 2027-01-02T04:19:53-08:00 (1798892393)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T04:21:40-08:00 (1798892500)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Load an instance ten times over one object that outlives them all, let the host read the object's
 * `constructor` outside any module's call, and shut each instance down: prints how many of the ended instances are still
 * there after garbage collection, and what the last read answered (#2733). Run with `--expose-gc`. The arguments are the
 * mode and the runtime. Prints one JSON line.
 * @module api_test_2733_view_per_instance.collected-each-boot
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const [mode = "eager", runtime = "async"] = process.argv.slice(2);
const here = path.dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

if (typeof globalThis.gc !== "function") {
	console.log(JSON.stringify({ skipped: true }));
	process.exit(0);
}

class Hidden {}
globalThis.__s = { hid: new Hidden() };

/**
 * Load one instance, read the shared object's `constructor` from the host, and shut the instance down. The locals die
 * with the call, so nothing of it holds the instance but what the framework kept.
 * @returns {Promise<{answered: string, ref: WeakRef}>} What the read answered, and the instance's weak reference.
 */
const scenario = async () => {
	const api = await slothlet({ base: path.join(here, "base"), mode, runtime, silent: true, permissions: { mode: "on" } });
	const hid = await api.v.give.take("hid");
	const answered = typeof hid.constructor;
	const ref = new WeakRef(api);
	await api.shutdown();
	return { answered, ref };
};

const refs = [];
let answered;
for (let boot = 0; boot < 10; boot++) {
	const one = await scenario();
	answered = one.answered;
	refs.push(one.ref);
}
let held = refs.length;
for (let round = 0; round < 40 && held > 0; round++) {
	await sleep(20);
	globalThis.gc();
	held = refs.filter((ref) => ref.deref() !== undefined).length;
}
console.log(JSON.stringify({ answered, held }));
process.exit(0);
