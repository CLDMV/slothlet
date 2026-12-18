/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/performance/cost-checks.mjs
 *	@Date: 2026-12-13T22:08:57-08:00 (1797228537)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-16T04:22:58-08:00 (1797423778)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Cost checks that used to be test rows: how the cost of an add grows with what is mounted, what handing a
 * cached value out in new run windows costs, what closing thousands of runs costs, what a second run's call waits on a
 * first run's call, and what `materialize.wait()` costs once everything is loaded. Each prints its numbers and asserts
 * nothing, as a wall-clock result belongs to a benchmark, not to a test that fails on a slow runner. The behaviour each
 * one sits beside is still tested, in exact counts, in `tests/vitests/suites`.
 *
 * Run with `npm run test:performance:costs` (`node --conditions=slothlet-dev tests/performance/cost-checks.mjs`).
 * @module tests/performance/cost-checks
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(process.cwd(), "tmp", "perf-cost-checks");
const STANDIN = path.resolve(HERE, "../../api_tests/api_test_standin_call_order/api");
const MATERIALIZE = path.resolve(HERE, "../../api_tests/api_test");

/**
 * Print one result line.
 * @param {string} name - The check.
 * @param {string} line - What it measured.
 * @returns {void}
 */
const report = (name, line) => console.log(`${name}: ${line}`);

/**
 * Open a run that runs host code inside it on request, until closed.
 * @param {object} api - The api.
 * @returns {{host: function(function(): *): Promise<*>, close: function(): Promise<void>}} The run's handle.
 */
function openRun(api) {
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
 * The 50th add outside a run against the 1st, best of 5.
 * @returns {Promise<void>}
 */
async function addCost() {
	const base = path.join(ROOT, "add", "base");
	const module = path.join(ROOT, "add", "module");
	mkdirSync(base, { recursive: true });
	mkdirSync(module, { recursive: true });
	writeFileSync(path.join(base, "p.mjs"), "export function p() {\n\treturn 1;\n}\n");
	for (let file = 0; file < 30; file++) {
		const lines = [];
		for (let fn = 0; fn < 5; fn++) lines.push(`export function f${fn}() {`, `\treturn ${file * 5 + fn};`, "}");
		writeFileSync(path.join(module, `file${file}.mjs`), lines.join("\n") + "\n");
	}
	const timed = async (api, key) => {
		const started = performance.now();
		await api.slothlet.api.add([key], module);
		return performance.now() - started;
	};
	for (const runtime of ["async", "live"]) {
		const warm = await slothlet({ base, runtime, mode: "eager", silent: true });
		await timed(warm, "warm");
		await warm.slothlet.shutdown();
		let first = Infinity;
		let fiftieth = Infinity;
		for (let sample = 0; sample < 5; sample++) {
			const api = await slothlet({ base, runtime, mode: "eager", silent: true });
			first = Math.min(first, await timed(api, "k0"));
			for (let index = 1; index < 49; index++) await api.slothlet.api.add([`k${index}`], module);
			fiftieth = Math.min(fiftieth, await timed(api, "k49"));
			await api.slothlet.shutdown();
		}
		report("add cost", `${runtime}: 1st ${first.toFixed(1)} ms, 50th ${fiftieth.toFixed(1)} ms, ratio ${(fiftieth / first).toFixed(2)}`);
	}
}

/**
 * A 50000-member cached value handed out in 10 new run windows, against its first copy.
 * @returns {Promise<void>}
 */
async function cachedCopyCost() {
	const base = path.join(ROOT, "cached", "api");
	mkdirSync(path.join(base, "big"), { recursive: true });
	writeFileSync(
		path.join(base, "big", "big.mjs"),
		["const big = {};", 'for (let i = 0; i < 50000; i++) big["k" + i] = { v: i };', "export function get() {", "\treturn big;", "}"].join(
			"\n"
		) + "\n"
	);
	for (const runtime of ["async", "live"]) {
		const api = await slothlet({ base, runtime, mode: "eager", silent: true });
		await api.big.get();
		const holder = openRun(api);
		await holder.host(() => null);
		let started = performance.now();
		await api.big.get();
		const firstCopy = performance.now() - started;
		let again = 0;
		for (let window = 0; window < 10; window++) {
			const run = openRun(api);
			await run.host(() => null);
			started = performance.now();
			await api.big.get();
			again += performance.now() - started;
			await run.close();
		}
		await holder.close();
		await api.slothlet.shutdown();
		report("cached copy cost", `${runtime}: first copy ${firstCopy.toFixed(1)} ms, 10 more windows ${again.toFixed(1)} ms`);
	}
}

/**
 * Closing 3000 runs, each with values handed out in its window.
 * @returns {Promise<void>}
 */
async function closeCost() {
	const base = path.join(ROOT, "close", "api");
	mkdirSync(path.join(base, "mk"), { recursive: true });
	writeFileSync(
		path.join(base, "mk", "mk.mjs"),
		[
			"export function make(i) {",
			"\treturn { i, inner: { deep: [i] } };",
			"}",
			"export const state = { n: 0 };",
			"export function set(n) {",
			"\tstate.n = n;",
			"\treturn n;",
			"}"
		].join("\n") + "\n"
	);
	for (const order of ["oldest first", "newest first"]) {
		for (const runtime of ["async", "live"]) {
			const api = await slothlet({ base, runtime, mode: "eager", silent: true });
			await api.mk.make(0);
			const runs = [];
			for (let index = 0; index < 3000; index++) {
				runs.push(openRun(api));
				await api.mk.make(index);
				await api.mk.make(index);
				await api.mk.set(index + 1);
			}
			const sequence = order === "oldest first" ? runs : [...runs].reverse();
			const started = performance.now();
			for (const run of sequence) await run.close();
			report("close cost", `${order} / ${runtime}: ${(performance.now() - started).toFixed(1)} ms for 3000 runs`);
			await api.slothlet.shutdown();
		}
	}
}

/**
 * How long a second run's call takes to answer while a first run's call waits at a gate.
 * @returns {Promise<void>}
 */
async function standInCallWait() {
	for (const runtime of ["async", "live"]) {
		for (const isolation of ["full", "partial"]) {
			const api = await slothlet({ base: STANDIN, mode: "lazy", runtime, silent: true, scope: { isolation } });
			let release;
			const gate = new Promise((resolve) => {
				release = resolve;
			});
			const slow = api.slothlet.context.run({}, async () => api.alpha.hold(gate));
			const quick = api.slothlet.context.run({}, async () => api.beta.ping());
			const started = performance.now();
			await quick;
			const waited = performance.now() - started;
			release("done");
			await slow;
			await api.slothlet.shutdown();
			report("second run's call", `${runtime} / ${isolation}: answered after ${waited.toFixed(1)} ms`);
		}
	}
}

/**
 * `materialize.wait()` once everything is loaded.
 * @returns {Promise<void>}
 */
async function materializeWait() {
	const api = await slothlet({ base: MATERIALIZE, mode: "lazy", loader: { materialize: true } });
	await api.slothlet.materialize.wait();
	const started = performance.now();
	await api.slothlet.materialize.wait();
	report("materialize.wait()", `${(performance.now() - started).toFixed(2)} ms once complete`);
	await api.shutdown();
}

rmSync(ROOT, { recursive: true, force: true });
try {
	await addCost();
	await cachedCopyCost();
	await closeCost();
	await standInCallWait();
	await materializeWait();
} finally {
	rmSync(ROOT, { recursive: true, force: true });
}
process.exit(0);
