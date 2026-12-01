/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_builtin_brand_copies/lib/realms.child.mjs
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
 * @fileoverview Child process of the realms suite: a worker thread with its own instance next to the main thread's,
 * and a node handed into a `vm` context.
 *
 * @description
 * Argument: `{ fixtureA, mode, runtime }`. Prints one result line.
 * @module api_test_builtin_brand_copies/lib/realms.child
 */

import vm from "node:vm";
import { types } from "node:util";
import { Worker } from "node:worker_threads";
import { snapshot, state, mount, finish, args, attempt, plainAnswers } from "./probe.mjs";

const { fixtureA, mode, runtime } = args();
const taken = snapshot();
const plain = await plainAnswers(fixtureA);

const worker = new Worker(new URL("./realms.worker.mjs", import.meta.url), { workerData: { fixtureA, mode, runtime } });
const inbox = [];
let wake = null;
worker.on("message", (message) => {
	inbox.push(message);
	wake?.();
});
worker.on("error", (error) => {
	inbox.push({ phase: "error", error: String(error?.stack ?? error) });
	wake?.();
});
/**
 * The next message from the worker.
 * @returns {Promise<object>} The message.
 */
async function next() {
	const deadline = Date.now() + 30000;
	while (inbox.length === 0) {
		if (Date.now() > deadline) return { phase: "timeout" };
		await new Promise((resolve) => {
			wake = resolve;
			setTimeout(resolve, 250);
		});
	}
	return inbox.shift();
}

const workerLoaded = await next();
const mainWhileWorkerUp = state(taken);

const A = (await import("@cldmv/slothlet")).default;
const api = await mount(A, fixtureA, { mode, runtime, attribution: "precise" });
const mainLoaded = state(taken);
worker.postMessage("shutdown");
const workerDown = await next();
const mainAfterWorker = state(taken);

const hostGet = await attempt(() => Map.prototype.get.call(api.owner.map, "a"));
const context = vm.createContext({ node: api.owner.map, real: new Map([["a", 1]]) });
const inContext = vm.runInContext(
	`(() => {
		const run = (step) => { try { return { value: step() }; } catch (error) { return { error: error instanceof TypeError ? "TypeError" : (error && error.name) || String(error) }; } };
		return { node: run(() => Map.prototype.get.call(node, "a")) };
	})()`,
	context
);
inContext.isProxy = types.isProxy(api.owner.map);
await api.slothlet.shutdown();
const mainEnd = state(taken);
await worker.terminate();
finish({ plain, workerLoaded, mainWhileWorkerUp, mainLoaded, workerDown, mainAfterWorker, hostGet, inContext, mainEnd });
