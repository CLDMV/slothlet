/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: api_tests/api_test_1369_awaiter/c.mjs
 *	@Date: 2026-12-25T12:42:24-08:00 (1798231344)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T12:42:24-08:00 (1798231344)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import fs from "node:fs";
import { self } from "@cldmv/slothlet/runtime";

/**
 * A call that stays waiting.
 * @param {Promise<void>} gate - What it waits for.
 * @returns {Promise<void>}
 */
export async function hold(gate) {
	await gate;
}

/**
 * Start a flow that awaits the thenable left on `globalThis`, and return without waiting for it.
 * @returns {void}
 */
export function start() {
	globalThis.awaiterStarted = (async () => {
		await null;
		return await globalThis.awaiterLeft;
	})();
}

/**
 * The same flow, started in a `run()` this module opens.
 * @returns {void}
 */
export function startInRun() {
	globalThis.awaiterStarted = self.slothlet.context.run({ user: "c" }, async () => {
		await null;
		return await globalThis.awaiterLeft;
	});
}

/**
 * Start a flow that calls `b` and awaits what it hands back, and return without waiting for it.
 * @param {string} op - What `then` does.
 * @param {string} route - Where it does it.
 * @param {string} [name] - Which of `b`'s functions it calls.
 * @returns {void}
 */
export function letGo(op, route, name = "give") {
	globalThis.awaiterStarted = (async () => {
		await null;
		return await self.b[name](op, route);
	})();
}

/**
 * Start a flow that awaits a thenable the host was handed, and return without waiting for it.
 * @param {{then: function}} thenable - The thenable.
 * @returns {void}
 */
export function letGoWith(thenable) {
	globalThis.awaiterStarted = (async () => {
		await null;
		return await thenable;
	})();
}

/**
 * Start a function of the host's, and return without waiting for it.
 * @param {function(): Promise<string>} run - The function.
 * @returns {void}
 */
export function letGoHost(run) {
	globalThis.awaiterStarted = run();
}

/**
 * Await a thenable the host was handed in a timer of this module's.
 * @param {{then: function}} thenable - The thenable.
 * @returns {void}
 */
export function timerWith(thenable) {
	globalThis.awaiterStarted = new Promise((resolve) => {
		setTimeout(async () => resolve(await thenable), 0);
	});
}

// A flow this file's load starts, with no call behind it: it awaits the thenable the host hands it.
if (globalThis.awaiterGate) {
	(async () => {
		const { thenable, done } = await globalThis.awaiterGate;
		done(await thenable);
	})();
}

/**
 * Start a flow that calls `b` before anything is awaited, and return without waiting for it.
 * @param {string} op - What `then` does.
 * @param {string} route - Where it does it.
 * @returns {void}
 */
export function letGoAtOnce(op, route) {
	globalThis.awaiterStarted = (async () => await self.b.give(op, route))();
}

/**
 * Start a flow that reads `v` itself after an `await`, and return without waiting for it.
 * @returns {void}
 */
export function letGoRead() {
	globalThis.awaiterStarted = (async () => {
		await null;
		return self.v.read();
	})().catch((error) => error.code);
}

/**
 * @param {function(): void} run - A function another module hands over, run in this call.
 * @returns {void}
 */
export function runs(run) {
	run();
}

/**
 * @param {function(): void} run - A function another module hands over, handed on to `e`.
 * @returns {void}
 */
export function passOn(run) {
	self.e.runs(run);
}

/**
 * @param {{then: function}} thenable - A thenable the host was handed.
 * @returns {string} What kind of value its `then` is.
 */
export function readThen(thenable) {
	return typeof thenable.then;
}
/**
 * Call `b` from a callback Node runs for this call, and await what it hands back there.
 * @param {string} op - What `then` does.
 * @param {string} route - Where it does it.
 * @returns {void}
 */
export function fsThen(op, route) {
	globalThis.awaiterStarted = new Promise((resolve) =>
		fs.stat(".", () => {
			(async () => await self.b.give(op, route))().then(resolve, (error) => resolve(error.code));
		})
	);
}

/**
 * The same, with the call of `b` after an `await`.
 * @param {string} op - What `then` does.
 * @param {string} route - Where it does it.
 * @returns {void}
 */
export function fsLate(op, route) {
	globalThis.awaiterStarted = new Promise((resolve) =>
		fs.stat(".", () => {
			(async () => {
				await null;
				return await self.b.give(op, route);
			})().then(resolve, (error) => resolve(error.code));
		})
	);
}

/**
 * Start a flow in a `run()` this module opens, which calls `b` after an `await`.
 * @param {string} op - What `then` does.
 * @param {string} route - Where it does it.
 * @returns {void}
 */
export function runLetGo(op, route) {
	globalThis.awaiterStarted = self.slothlet.context
		.run({ user: "c" }, async () => {
			await null;
			return await self.b.give(op, route);
		})
		.catch((error) => error.code);
}

/**
 * The same, with the call of `b` before anything is awaited.
 * @param {string} op - What `then` does.
 * @param {string} route - Where it does it.
 * @returns {void}
 */
export function runAtOnce(op, route) {
	globalThis.awaiterStarted = self.slothlet.context
		.run({ user: "c" }, async () => await self.b.give(op, route))
		.catch((error) => error.code);
}

/**
 * Start a flow in a `run()` that returns before the flow calls `b`.
 * @param {string} op - What `then` does.
 * @param {string} route - Where it does it.
 * @returns {void}
 */
export function detachedInRun(op, route) {
	globalThis.awaiterStarted = self.slothlet.context
		.run({ user: "c" }, () => {
			const flow = (async () => {
				await null;
				await null;
				return await self.b.give(op, route);
			})();
			return { flow };
		})
		.then((held) => held.flow)
		.catch((error) => error.code);
}

/**
 * @param {string} op - What `then` does.
 * @param {string} route - Where it does it.
 * @param {function(): void} callback - Run in this call before `b` is called.
 * @returns {Promise<string>} What awaiting `b`'s thenable gives.
 */
export async function withCb(op, route, callback) {
	callback();
	return await self.b.give(op, route);
}

/**
 * Start a flow that waits for a promise made earlier, then calls `b`.
 * @param {string} op - What `then` does.
 * @param {string} route - Where it does it.
 * @returns {void}
 */
export function oldGive(op, route) {
	globalThis.awaiterStarted = (async () => {
		await globalThis.awaiterOld;
		return await self.b.give(op, route);
	})().catch((error) => error.code);
}
