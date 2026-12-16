/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tools/coverage/browser-leg.mjs
 *	@Date: 2026-12-16T01:06:31-08:00 (1797411991)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-16T01:28:35-08:00 (1797413315)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview One leg of the browser coverage jobs in CI: runs the browser suite in the engine named by `COVERAGE_BROWSER`
 * (chromium when unset) and leaves the report in `coverage-browser/`. Only Chromium collects v8 coverage, so it runs with
 * `--coverage`; Firefox and WebKit run the suite alone and leave an empty `coverage-final.json`, which the merge reads as
 * adding nothing, so the coverage job's stage step finds a folder even when their suite failed — the leg then fails
 * once, on its own exit status; only a Chromium leg that produced nothing fails the stage step.
 * @module tools/coverage/browser-leg
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const engine = process.env.COVERAGE_BROWSER ?? "chromium";
const args = [
	"--conditions=slothlet-dev",
	resolve(REPO, "node_modules/vitest/vitest.mjs"),
	"run",
	"--config",
	resolve(REPO, ".configs/vitest.browser.config.mjs")
];
if (engine === "chromium") args.push("--coverage");

rmSync(resolve(REPO, "coverage-browser"), { recursive: true, force: true });
const run = spawnSync(process.execPath, args, { cwd: REPO, stdio: "inherit", env: { ...process.env, SLOTHLET_BROWSER_ENGINES: engine } });
// The empty report goes down even when the suite failed (it is what a no-coverage leg always leaves), so the leg
// fails once with its own exit status and the coverage job's stage step finds a report.
if (engine !== "chromium") {
	mkdirSync(resolve(REPO, "coverage-browser"), { recursive: true });
	writeFileSync(resolve(REPO, "coverage-browser/coverage-final.json"), "{}\n");
}
if (run.status !== 0) process.exit(run.status ?? 1);
