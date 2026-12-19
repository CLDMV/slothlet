/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-structures/inspect-api-floating-rejection.test.vitest.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T09:48:50-08:00 (1797702530)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The inspection survives a fixture's floating rejection and fails the exit code (#1583).
 * @description
 * A fixture whose module starts background work that rejects — a promise nothing holds — leaves the inspection child
 * holding an unhandled rejection. The tool survives it, reports it on the stderr the comparison reads, and fails the
 * exit code; a survived rejection is a failure of the inspected api's behavior, never a pass. The report is complete
 * all the same: the tool still prints the api shape. The fixture is written at run time under `tmp/`, outside
 * `api_tests/`, so the structures sweep never loads a fixture whose every run must exit non-zero.
 * @module tests/vitests/suites/api-structures/inspect-api-floating-rejection
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const FIXTURE_ROOT = path.join(ROOT, "tmp", "inspect-floating-rejection");
const FIXTURE_NAME = "api_test_1583_floating_rejection";

beforeAll(() => {
	rmSync(FIXTURE_ROOT, { recursive: true, force: true });
	const api = path.join(FIXTURE_ROOT, "api_tests", FIXTURE_NAME, "api");
	mkdirSync(api, { recursive: true });
	writeFileSync(
		path.join(api, "floating.mjs"),
		[
			"/**",
			" * A promise nothing holds: it rejects at once, and only the unhandled rejection report surfaces later.",
			" * Nothing in the inspection awaits it.",
			" */",
			'Promise.reject(new Error("floating rejection 1583"));',
			"",
			"/**",
			" * A member, so the api is not empty.",
			" */",
			'export const marker = "floating";',
			""
		].join("\n")
	);
});

afterAll(() => {
	rmSync(FIXTURE_ROOT, { recursive: true, force: true });
});

/**
 * Run the inspection tool on the floating-rejection fixture.
 * @param {"--eager"|"--lazy"} modeFlag - Mode flag.
 * @returns {import("node:child_process").SpawnSyncReturns<string>} Everything the child did.
 */
function runTool(modeFlag) {
	return spawnSync("node", [path.join(ROOT, "tools", "dev", "inspect-api-structure.mjs"), FIXTURE_NAME, modeFlag], {
		cwd: FIXTURE_ROOT,
		encoding: "utf8",
		env: { ...process.env, NODE_ENV: "development", NODE_OPTIONS: "--conditions=slothlet-dev" }
	});
}

describe.each(["--eager", "--lazy"])("inspect-api-structure with a floating rejection (%s)", (modeFlag) => {
	it("exits 1, reports the rejection, and still prints the api shape", () => {
		const result = runTool(modeFlag);
		expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(1);
		expect(result.stderr).toContain("FLOATING_REJECTION");
		const line = result.stdout.split("\n").find((entry) => entry.startsWith("API Shape: "));
		expect(line, result.stderr).toBeDefined();
	});
});
