/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/patches/promise-hook-lifecycle.test.vitest.mjs
 *	@Date: 2026-12-02T09:20:00-08:00 (1796232000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T17:13:41-08:00 (1796260421)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The handled-promises patch through real instances: the engine's promise hook (#745) is installed with
 * the first holder and taken off with the last, so a failed first load, a `shutdown()`, and an instance dropped
 * without `shutdown()` leave nothing of it installed, while an instance that is up keeps it on.
 *
 * @description
 * The hook has no member a test can read, so the child (`tests/vitests/setup/promise-hook-lifecycle.mjs`) stands in
 * for `v8.promiseHooks.createHook` before importing slothlet and counts what was created and stopped. It is a separate
 * process so nothing else in the worker creates a promise hook of its own.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";

const PROBE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../setup/promise-hook-lifecycle.mjs");
const ROOT = path.join(process.cwd(), "tmp", "promise-hook-lifecycle");
const OK_BASE = path.join(ROOT, "ok");
const BAD_BASE = path.join(ROOT, "bad");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(OK_BASE, "ok"), { recursive: true });
	mkdirSync(path.join(BAD_BASE, "bad"), { recursive: true });
	writeFileSync(path.join(OK_BASE, "ok", "ok.mjs"), 'export function ping() {\n\treturn "pong";\n}\n');
	writeFileSync(path.join(BAD_BASE, "bad", "bad.mjs"), 'throw new Error("bad.mjs refuses to load");\n');
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * Run the probe child for one scenario.
 * @param {string} scenario - What the child does with the instance: "failed", "drop", "shutdown" or "up".
 * @param {string} base - The base folder the instance loads.
 * @param {string} runtime - The runtime.
 * @param {string} mode - The mode.
 * @returns {{created: number, stopped: number}} The hooks created, and how many of them are stopped.
 */
function probe(scenario, base, runtime, mode) {
	const run = spawnSync(process.execPath, ["--expose-gc", "--conditions=slothlet-dev", PROBE, scenario, base, runtime, mode], {
		encoding: "utf8",
		timeout: 120_000
	});
	expect(run.stderr).toBe("");
	return JSON.parse(run.stdout.trim());
}

describe.each(["async", "live"])("the handled-promises patch through instances (%s runtime)", (runtime) => {
	it("goes on with the first instance and comes off with its shutdown", () => {
		const up = probe("up", OK_BASE, runtime, "eager");
		expect(up.created).toBeGreaterThanOrEqual(1);
		expect(up.stopped).toBeLessThan(up.created);
		const down = probe("shutdown", OK_BASE, runtime, "eager");
		expect(down.created).toBeGreaterThanOrEqual(1);
		expect(down.stopped).toBe(down.created);
	});

	it("leaves nothing installed after a failed first load", () => {
		for (const mode of ["eager", "lazy"]) {
			const count = probe("failed", BAD_BASE, runtime, mode);
			expect(count.created).toBeGreaterThanOrEqual(1);
			expect(count.stopped).toBe(count.created);
		}
	});

	it("leaves nothing installed after an instance is dropped and collected", () => {
		for (const mode of ["eager", "lazy"]) {
			const count = probe("drop", OK_BASE, runtime, mode);
			expect(count.created).toBeGreaterThanOrEqual(1);
			expect(count.stopped).toBe(count.created);
		}
	});
});
