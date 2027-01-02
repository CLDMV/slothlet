/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_2733_view_per_instance/collected.mjs
 *	@Date: 2027-01-02T00:00:00-08:00 (1798876800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T00:36:09-08:00 (1798878969)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Load an instance, read a `Buffer` method in a module's call (the read that leaves a view kept for the
 * whole process on next, #2733), shut the instance down, drop it and collect garbage: prints whether the instance was
 * collected, and what the read answered. Run with `--expose-gc`. The arguments are the mode and the runtime. Prints
 * one JSON line.
 * @module api_test_2733_view_per_instance.collected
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

/**
 * Load the instance, read the `Buffer` method in the module's call, and shut it down: answers the read and a weak
 * reference to the instance. The locals die with the call, so nothing of the scenario holds the instance but what the
 * framework kept.
 * @returns {Promise<{answered: string, ref: WeakRef}>} What the read answered, and the instance's weak reference.
 */
const scenario = async () => {
	const root = path.join(here, "base");
	globalThis.__s = { buf: Buffer.from("abc") };
	const api = await slothlet({ base: root, mode, runtime, silent: true, permissions: { mode: "on" } });
	await api.slothlet.api.add("b", path.join(here, "b-plain"), { id: "b" });
	await api.v.data.mine();
	const ops = api.b.ops ?? api.b;
	let answered;
	try {
		answered = await ops.go(() => api.v.data.buf.toString());
	} catch (error) {
		answered = error?.code ?? error?.name;
	}
	const ref = new WeakRef(api);
	await api.shutdown();
	return { answered, ref };
};

const { answered, ref } = await scenario();
let collected = false;
for (let round = 0; round < 40 && !collected; round++) {
	await sleep(20);
	globalThis.gc();
	collected = ref.deref() === undefined;
}
console.log(JSON.stringify({ answered, collected }));
process.exit(0);
