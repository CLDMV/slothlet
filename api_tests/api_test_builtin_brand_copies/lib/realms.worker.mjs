/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_builtin_brand_copies/lib/realms.worker.mjs
 *	@Date: 2026-11-30T21:16:16-08:00 (1796102176)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T21:33:27-08:00 (1796103207)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Worker thread of the realms suite: loads one instance, reports its brand state and a brand call, shuts
 * down when told and reports again.
 * @module api_test_builtin_brand_copies/lib/realms.worker
 */

import { parentPort, workerData } from "node:worker_threads";
import { snapshot, state, mount, attempt } from "./probe.mjs";

const { fixtureA, mode, runtime } = workerData;
const taken = snapshot();
try {
	const A = (await import("@cldmv/slothlet")).default;
	const api = await mount(A, fixtureA, { mode, runtime });
	const get = await attempt(() => Map.prototype.get.call(api.owner.map, "a"));
	parentPort.postMessage({ phase: "loaded", state: state(taken), get });
	parentPort.once("message", async () => {
		await api.slothlet.shutdown();
		parentPort.postMessage({ phase: "down", state: state(taken) });
	});
} catch (error) {
	parentPort.postMessage({ phase: "error", error: String(error?.stack ?? error) });
}
