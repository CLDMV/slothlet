/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/run-copy-cost.test.vitest.mjs
 *	@Date: 2026-12-09T00:00:00-08:00 (1796803200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T00:00:00-08:00 (1796803200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What an `add()` costs as the tree grows (#936): the instance's own add must not slow down with how much
 * is mounted, and the add history a run's first change replays is counted.
 *
 * @description
 * Fixture (written at run time): a base with one file, and a module folder of 30 files with 5 exported functions each,
 * mounted at a new top-level key per add. The timing row compares the median of several back-to-back pairs' ratios, never
 * milliseconds.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { treeCopyCounts } from "#helpers/flow-stores";

const ROOT = path.join(process.cwd(), "tmp", "run-copy-cost");
const BASE = path.join(ROOT, "base");
const MODULE = path.join(ROOT, "module");

/**
 * How many files the mounted module folder has.
 * @type {number}
 */
const FILES = 30;

/**
 * How many back-to-back pairs of adds the cost row compares.
 * @type {number}
 */
const SAMPLES = 21;

/**
 * How many adds come before the one measured.
 * @type {number}
 */
const PRIOR_ADDS = 24;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	mkdirSync(MODULE, { recursive: true });
	writeFileSync(path.join(BASE, "p936.mjs"), "export function p() {\n\treturn 1;\n}\n");
	for (let file = 0; file < FILES; file++) {
		const lines = [];
		for (let fn = 0; fn < 5; fn++) lines.push(`export function f${fn}() {`, `\treturn ${file * 5 + fn};`, "}");
		writeFileSync(path.join(MODULE, `file${file}.mjs`), lines.join("\n") + "\n");
	}
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * A fresh instance with the one-file base.
 * @param {string} runtime - "async" or "live".
 * @returns {Promise<object>} The api.
 */
function fresh(runtime) {
	return slothlet({ base: BASE, runtime, mode: "eager", silent: true, diagnostics: true });
}

/**
 * Mount the module folder at a new top-level key and report how long it took.
 * @param {object} api - The api.
 * @param {string} key - The key.
 * @returns {Promise<number>} Milliseconds.
 */
async function timedAdd(api, key) {
	const started = performance.now();
	await api.slothlet.api.add([key], MODULE);
	return performance.now() - started;
}

describe.each(["async", "live"])("add cost against what is mounted — %s", (runtime) => {
	it("the first add inside a run replays the whole add history (current baseline: 24 ops; the copy-on-write change takes this to 0)", async () => {
		const api = await fresh(runtime);
		try {
			for (let index = 0; index < PRIOR_ADDS; index++) await api.slothlet.api.add([`m${index}`], MODULE);
			const before = treeCopyCounts(api).replayedOps;
			await api.slothlet.context.run({}, async () => {
				await api.slothlet.api.add(["inrun"], MODULE);
			});
			expect(treeCopyCounts(api).replayedOps - before).toBe(PRIOR_ADDS);
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("an add outside a run on a tree holding 49 mounts costs within 1.5x of the same add on an empty one", async () => {
		// Warm up: the module's files are loaded once and the engine has seen the code paths.
		const warm = await fresh(runtime);
		await timedAdd(warm, "warm");
		await warm.slothlet.shutdown();
		// Two instances kept open. Both take the same adds from here on, so the one holds 49 mounts more than the other for
		// the whole run and nothing grows between samples that does not grow on both.
		const small = await fresh(runtime);
		const large = await fresh(runtime);
		try {
			for (let index = 0; index < 49; index++) await large.slothlet.api.add([`k${index}`], MODULE);
			const ratios = [];
			for (let sample = 0; sample < SAMPLES; sample++) {
				// Back to back, in turn first, so a burst of load on the machine falls on both sides of a pair alike.
				let smallMs;
				let largeMs;
				if (sample % 2 === 0) {
					smallMs = await timedAdd(small, `s${sample}`);
					largeMs = await timedAdd(large, `s${sample}`);
				} else {
					largeMs = await timedAdd(large, `s${sample}`);
					smallMs = await timedAdd(small, `s${sample}`);
				}
				ratios.push(largeMs / smallMs);
			}
			ratios.sort((left, right) => left - right);
			// The median of the pairs' ratios: a pair that load split in two moves its own ratio and nothing else.
			expect(ratios[Math.floor(SAMPLES / 2)]).toBeLessThan(1.5);
		} finally {
			await small.slothlet.shutdown();
			await large.slothlet.shutdown();
		}
	}, 120000);
});
