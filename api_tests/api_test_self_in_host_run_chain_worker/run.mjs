/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_self_in_host_run_chain_worker/run.mjs
 *	@Date: 2026-12-13T23:11:05-08:00 (1797232265)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T20:54:33-08:00 (1797656073)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Runs, in a worker thread so a run that does not return can be stopped, the host reading an object whose
 * getter puts `self.w` back where it sits, many times in one `run()`, and reports how long it took.
 * @module api_test_self_in_host_run_chain_worker/run
 */

import { parentPort, workerData } from "node:worker_threads";
import slothlet from "@cldmv/slothlet";

const api = await slothlet({ base: workerData.base, mode: workerData.mode, runtime: workerData.runtime, silent: true });
const started = Date.now();
await api.slothlet.context.run({}, async () => {
	const object = await api.r.act.make();
	for (let index = 0; index < workerData.times; index++) void object.x;
});
const ok = (await api.w.t.value) === 1;
const took = Date.now() - started;
await api.slothlet.shutdown();
parentPort.postMessage({ ok, took });
