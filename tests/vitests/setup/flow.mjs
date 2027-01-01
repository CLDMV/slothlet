/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/flow.mjs
 *	@Date: 2026-12-29T13:43:33-08:00 (1798580613)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:06-08:00 (1798825386)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Shared await/flow helpers the suites re-declared per file.
 * @module tests/vitests/setup/flow
 */

import v8 from "node:v8";
import vm from "node:vm";
import { gate } from "./gate.mjs";
import { outcome } from "./outcome.mjs";

/**
 * Await a call when one is given, so a suite can pass either a function or nothing.
 * @param {Function|undefined} func - The call to await, or undefined.
 * @param {...unknown} args - Arguments for the call.
 * @returns {Promise<void>}
 */
export async function materialize(func, ...args) {
	if (typeof func === "function") {
		await func(...args);
	}
}

/**
 * Resolve to "resolved" / "rejected" / "pending" once the promise settles or the budget runs out.
 * @param {Promise<unknown>} promise - The promise to watch.
 * @param {number} ms - Milliseconds before "pending" wins.
 * @returns {Promise<"resolved"|"rejected"|"pending">} The outcome label.
 */
export async function settlesWithin(promise, ms) {
	return Promise.race([
		promise.then(
			() => "resolved",
			() => "rejected"
		),
		new Promise((resolve) => setTimeout(() => resolve("pending"), ms))
	]);
}

/**
 * Run 100 macrotask turns so queued work drains.
 * @returns {Promise<void>}
 */
export async function turns() {
	for (let ofIndex = 0; ofIndex < 100; ofIndex++) await new Promise((resolve) => setImmediate(resolve));
}

/**
 * Poll a predicate until it holds or the budget runs out.
 * @param {() => boolean} test - The predicate.
 * @param {number} [ms=2000] - Milliseconds before giving up.
 * @returns {Promise<boolean>} True once the predicate held, false on timeout.
 */
export async function until(test, ms = 2000) {
	const end = Date.now() + ms;
	while (!test()) {
		if (Date.now() > end) return false;
		await new Promise((resolve) => {
			setTimeout(resolve, 1);
		});
	}
	return true;
}

/**
 * Run a call inside the instance's own run scope.
 * @param {object} api - Slothlet API proxy.
 * @param {Function} fn - The call.
 * @returns {Promise<unknown>} The call's outcome.
 */
export const inRun = (api, fn) => api.slothlet.context.run({}, fn);

/**
 * Read a slot through a chain of lazily-loaded nodes.
 * @param {object} api - Slothlet API proxy.
 * @param {string[]} path - The slot names, in order.
 * @returns {Promise<unknown>} The final node.
 */
export const readSlot = async (api, path) => {
	let node = api;
	for (const segment of path) node = await node[segment];
	return node;
};

/**
 * Strip runtime-only fields from a held comparison view.
 * @param {object|null} seen - The held view.
 * @param {string} runtime - The runtime the view came from.
 * @returns {object} The comparable remainder.
 */
export const comparedHeld = (seen, runtime) => {
	if (seen === null || typeof seen !== "object") return seen;
	const rest = { ...seen };
	if (runtime === "async") delete rest.backIsSame;
	return rest;
};

/**
 * Call fn at a given stack depth, recursing down first.
 * @param {number} depth - How many frames to add.
 * @param {Function} fn - The call.
 * @returns {unknown} The call's outcome.
 */
export const pad = (depth, fn) => (depth > 0 ? pad(depth - 1, fn) : fn());

/**
 * Whether the instance's materialization settles within ten seconds.
 * @param {object} api - Slothlet API proxy.
 * @returns {Promise<boolean>} True once materialization settles.
 */
export function settles(api) {
	let timer;
	return Promise.race([
		api.slothlet.materialize.wait().then(() => true),
		new Promise((resolve) => {
			timer = setTimeout(() => resolve(false), 10000);
		})
	]).finally(() => clearTimeout(timer));
}

/**
 * Whether a promise settles before a limit, clearing the timer either way.
 * @param {Promise<unknown>} promise - The promise to watch.
 * @param {number} ms - The limit in milliseconds.
 * @returns {Promise<boolean>} True once the promise wins the race.
 */
export async function settlesWithinBool(promise, ms) {
	let timer;
	const timeout = new Promise((resolve) => {
		timer = setTimeout(() => resolve(false), ms);
	});
	const settled = await Promise.race([promise.then(() => true), timeout]);
	clearTimeout(timer);
	return settled;
}

/**
 * Build a suite's result reader over one child-result map.
 * @param {Map<string, object>} results - The suite's child results by name.
 * @returns {(name: string) => object} The reader.
 */
export function makeResultOf(results) {
	return function resultOf(name) {
		const outcome = results.get(name);
		if (!outcome?.result) throw new Error(`child produced no result (status ${outcome?.status}):\n${outcome?.stderr?.slice(-4000)}`);
		return outcome.result;
	};
}

/**
 * Run jobs on the instance's own run scope through one queue, answering each job's value or throwing its refusal.
 * @param {object} api - Slothlet API proxy.
 * @returns {{host: (fn: Function) => Promise<unknown>, close: () => Promise<void>}} The run's host and its close.
 */
export function openRun(api) {
	const queue = [];
	let wake = null;
	const next = () =>
		queue.length
			? Promise.resolve(queue.shift())
			: new Promise((resolve) => {
					wake = resolve;
				});
	const done = api.slothlet.context.run({}, async () => {
		for (;;) {
			const job = await next();
			if (job === null) return;
			try {
				job.resolve({ value: await job.fn() });
			} catch (error) {
				job.resolve({ threw: error });
			}
		}
	});
	const push = (job) => {
		if (wake !== null) {
			const resolve = wake;
			wake = null;
			resolve(job);
		} else queue.push(job);
	};
	return {
		host: (fn) =>
			new Promise((resolve) => push({ fn, resolve })).then((outcome) => {
				if ("threw" in outcome) throw outcome.threw;
				return outcome.value;
			}),
		close: async () => {
			push(null);
			await done;
		}
	};
}

/**
 * Build a suite's settle waiter over one snapshot-count reader and one immediate scheduler.
 * @param {() => object} snapshotCounts - The suite's counts reader.
 * @param {(resolve: Function) => void} rawSetImmediate - The suite's raw immediate scheduler.
 * @returns {() => Promise<void>} The waiter.
 */
export function makeSettledWaiter(snapshotCounts, rawSetImmediate) {
	return async function settled() {
		for (let turn = 0; turn < 50 && snapshotCounts().runs !== 0; turn++) await new Promise((resolve) => rawSetImmediate(resolve));
	};
}

/**
 * Build a suite's gc flusher over one immediate and one timeout scheduler.
 * @param {(resolve: Function) => void} rawSetImmediate - The suite's raw immediate scheduler.
 * @param {(resolve: Function, ms: number) => void} rawSetTimeout - The suite's raw timeout scheduler.
 * @returns {() => Promise<void>} The flusher.
 */
export function makeGcCollect(rawSetImmediate, rawSetTimeout) {
	return async function collect() {
		v8.setFlagsFromString("--expose-gc");
		const gc = globalThis.gc ?? vm.runInNewContext("gc");
		for (let round = 0; round < 8; round++) {
			for (let step = 0; step < 3; step++) await new Promise((resolve) => rawSetImmediate(resolve));
			gc();
			await new Promise((resolve) => rawSetTimeout(resolve, 10));
		}
	};
}

/**
 * The lazy-view reads a mirror-order suite walks, keyed off the member's name.
 * @param {string} name - The member's name.
 * @returns {unknown[][]} One row per read.
 */
export const readsOf = (name) => {
	const [value, object] = name.endsWith("Arr") ? [0, 1] : ["hid", "obj"];
	return [
		["extensible"],
		["keys"],
		["names"],
		["has", value],
		["get", value],
		["describe", value],
		["below", object],
		["belowDescribed", object],
		["json"]
	];
};

/**
 * Build a suite's per-call stack-read counter over one stack-read reader.
 * @param {() => number} stackReadCount - The suite's stack-read counter.
 * @returns {(api: object, depth: number, warmup?: number) => number} The counter.
 */
export function makeReadsPerCall(stackReadCount) {
	return function readsPerCall(api, depth, warmup = 20) {
		let reads = 0;
		pad(depth, () => {
			for (let i = 0; i < warmup; i++) api.math.add(1, 2);
			const before = stackReadCount();
			api.math.add(1, 2);
			reads = stackReadCount() - before;
		});
		return reads;
	};
}

/**
 * The four secret reads a reload-window suite compares.
 * @param {object} api - Slothlet API proxy.
 * @returns {Promise<object>} Each read's outcome.
 */
export async function secretAnswers(api) {
	return {
		host: await outcome(() => api.b.secret()),
		sync: await outcome(() => api.a.secretVia()),
		async: await outcome(() => api.a.secretLater()),
		own: await outcome(() => api.a.innerVia())
	};
}

/**
 * Build a suite's held-reload helper over one hold symbol.
 * @param {symbol} hold - The suite's hold symbol.
 * @returns {(api: object) => Promise<object>} The helper.
 */
export function makeHoldReload(hold) {
	return async function holdReload(api) {
		const entered = gate();
		const held = gate();
		globalThis[hold] = { entered: entered.release, promise: held.promise };
		const reloading = api.slothlet.reload();
		// Let the reload go on if an assertion fails, so shutdown does not wait on it forever.
		reloading.catch(() => {});
		await entered.promise;
		return {
			reloading,
			release() {
				delete globalThis[hold];
				held.release();
			}
		};
	};
}

/**
 * Spin until a URL's _reload stamp is in the past, so a reload cache entry goes stale.
 * @param {string} url - The URL carrying the _reload stamp.
 * @returns {void}
 */
export function pastStamp(url) {
	const stamp = Number(new URL(url).searchParams.get("_reload"));
	while (Date.now() <= stamp);
}

/**
 * Poll an instance's probe result up to two seconds.
 * @param {object} api - Slothlet API proxy.
 * @returns {Promise<object|null>} The probe's outcome, or null on timeout.
 */
export const waitOutcome = async (api) => {
	for (let tries = 0; tries < 200; tries++) {
		const outcome = await api.probe.result();
		if (outcome) return outcome;
		await new Promise((resolve) => setTimeout(resolve, 10));
	}
	return null;
};

/**
 * Run a call inside the instance's own run scope that opens, waits for a change, then answers.
 * @param {object} api - Slothlet API proxy.
 * @param {(view: unknown) => Promise<unknown>} body - What the run answers.
 * @param {() => Promise<void>|void} change - The change made while the run is open.
 * @returns {Promise<unknown>} The run's outcome.
 */
export async function changedAfterOpenOn(api, body, change) {
	let opened;
	let release;
	const open = new Promise((resolve) => (opened = resolve));
	const go = new Promise((resolve) => (release = resolve));
	const running = api.slothlet.context.run.self({}, async (view) => {
		opened();
		await go;
		return body(view);
	});
	await open;
	await change();
	release();
	return running;
}
