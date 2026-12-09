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
 * mounted at a new top-level key per add. Timing rows compare ratios of the minimum over several samples, never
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

	it("the 50th add outside a run costs within 1.5x of the 1st", async () => {
		// Warm up: the module's files are loaded once and the engine has seen the code paths.
		const warm = await fresh(runtime);
		await timedAdd(warm, "warm");
		await warm.slothlet.shutdown();
		let first = Infinity;
		let fiftieth = Infinity;
		for (let sample = 0; sample < 5; sample++) {
			const api = await fresh(runtime);
			try {
				first = Math.min(first, await timedAdd(api, "k0"));
				for (let index = 1; index < 49; index++) await api.slothlet.api.add([`k${index}`], MODULE);
				fiftieth = Math.min(fiftieth, await timedAdd(api, "k49"));
			} finally {
				await api.slothlet.shutdown();
			}
		}
		expect(fiftieth).toBeLessThan(first * 1.5);
	}, 120000);
});
