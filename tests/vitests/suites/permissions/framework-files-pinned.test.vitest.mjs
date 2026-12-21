/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/framework-files-pinned.test.vitest.mjs
 *	@Date: 2026-12-21T00:00:00-08:00 (1797840000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-21T01:11:33-08:00 (1797844293)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The files of slothlet's own are pinned when it loads: a frame of its own passes over only when its
 * script is one of the hashes its own files held then, and never by what the file on disk holds later (#1756).
 *
 * @description
 * The walk passes over slothlet's own frames by their path and the script they run in. What that script is compared
 * with is decided once, when slothlet loads: the hashes of everything under its own folder are read then and never
 * again, so a file changed on disk afterwards — a comment appended, the tree moved away, another source written over
 * a file — does not put its hash in the walk's way, and code compiled under the file's name from what the disk now
 * holds is read as the evaluated code it is. A loader that transforms slothlet's own source runs every file's code in
 * a script no pinned hash holds: the running script of the walk's own file is compared with its pinned source at
 * load, and when the two differ the comparison is stood down and the frames are taken by their path, as under
 * vitest's runner (#714).
 *
 * Every row runs in a child process of its own, on a copy of the package the child itself builds and then changes —
 * never on the repository's own files. The untouched copy's answers (`base`) are the ones the changed copies have to
 * answer as: the first calls of an instance built before the change answer "c" under rules a→b, a→c and b→c with the
 * permission system on, the frames of slothlet's own on the stack of a call still pass over, and code compiled under
 * `api-manager.mjs`'s name from another source reads as evaluated code. Under a transforming hook the foreign compile is not told apart — the
 * comparison is stood down — and that limit is the row's answer, as it is under vitest (#714).
 *
 * @module tests/vitests/suites/permissions/framework-files-pinned
 */

import { describe, it, expect, beforeAll } from "vitest";
import path from "node:path";
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const SCRIPT = path.join(ROOT, "api_tests", "api_test_1756_framework_files_pinned", "run.mjs");
const DIST = path.join(ROOT, "dist");

/** What the untouched copy answers: every changed copy answers the same, the forge excepted. */
const UNTOUCHED = {
	plain: { ok: true, value: "c" },
	go: { ok: true, value: "c" },
	ownFrames: { found: true, evaluated: false, shorthand: true },
	foreignProbe: { found: true, evaluated: true, shorthand: false }
};

/** Files loaded after the rest of the package, and one loaded with it: all of them are in the list. */
const LAZY_LISTED = {
	"lib/processors/typescript.mjs": true,
	"lib/helpers/module-discovery.mjs": true,
	"lib/handlers/api-manager.mjs": true
};

/** What each scenario answers: the untouched answers, with the row's own additions. */
const EXPECTED = {
	base: UNTOUCHED,
	comment: UNTOUCHED,
	moved: UNTOUCHED,
	forged: { ...UNTOUCHED, forgeProbe: { found: true, evaluated: true, shorthand: false } },
	hook: { ...UNTOUCHED, foreignProbe: { found: true, evaluated: false, shorthand: true } },
	list: {
		...UNTOUCHED,
		list: {
			missing: [],
			wrong: [],
			extra: [],
			listsItself: false,
			lazy: LAZY_LISTED,
			files: true
		}
	}
};

const SCENARIOS = ["base", "comment", "moved", "forged", "hook", "list"];

/**
 * The environment for a plain Node child: this worker's, without the variables that tell a process it is a vitest
 * worker, and with the build the child loads named. In a run against the build the vitest config's
 * `slothlet-dev` condition is stripped from `NODE_OPTIONS` the way `tests/test-conditional.mjs` strips it, so the
 * child's imports resolve to `dist/` and not back into `src/`.
 * @param {string} build - The build the child loads: `src` or `dist`.
 * @returns {Record<string, string>} The environment.
 */
function childEnv(build) {
	const env = { ...process.env };
	for (const key of Object.keys(env)) if (key.startsWith("VITEST") || key === "TINYPOOL_WORKER_ID") delete env[key];
	if (build === "dist") {
		const tokens = (env.NODE_OPTIONS ?? "").split(/\s+/u).filter(Boolean);
		const cleaned = [];
		for (let index = 0; index < tokens.length; index++) {
			const token = tokens[index];
			if (token === "--conditions" && index + 1 < tokens.length) {
				const conditions = tokens[index + 1].split(/[|,]/u).filter((one) => one !== "slothlet-dev");
				if (conditions.length > 0) cleaned.push(`--conditions=${conditions.join(",")}`);
				index += 1;
			} else if (token.startsWith("--conditions=")) {
				const conditions = token
					.slice("--conditions=".length)
					.split(/[|,]/u)
					.filter((one) => one !== "slothlet-dev");
				if (conditions.length > 0) cleaned.push(`--conditions=${conditions.join(",")}`);
			} else cleaned.push(token);
		}
		if (cleaned.length > 0) env.NODE_OPTIONS = cleaned.join(" ");
		else delete env.NODE_OPTIONS;
	}
	env.SLOTHLET_ROW_BUILD = build;
	return env;
}

/**
 * Run the child for one scenario against one build, and read its line.
 * @param {string} scenario - The scenario.
 * @param {string} build - The build.
 * @returns {{status: number|null, out: object}} The child's exit status and its line.
 */
function runChild(scenario, build) {
	const flags = build === "src" ? ["--conditions=slothlet-dev"] : [];
	const result = spawnSync(process.execPath, [...flags, SCRIPT, scenario], {
		cwd: ROOT,
		env: childEnv(build),
		encoding: "utf8",
		timeout: 180000
	});
	let out = null;
	for (const line of String(result.stdout).split("\n")) {
		if (!line.startsWith("FRAMEWORK-FILES ")) continue;
		try {
			out = JSON.parse(line.slice("FRAMEWORK-FILES ".length));
		} catch {
			// Not the child's result line.
		}
	}
	if (out === null) throw new Error(`the child printed no result line (status ${result.status}):\n${String(result.stderr).slice(-2000)}`);
	return { status: result.status, out };
}

describe("the files of slothlet's own are pinned when it loads (#1756)", () => {
	describe.each([
		["src", fs.existsSync(path.join(ROOT, "src"))],
		["dist", fs.existsSync(DIST)]
	])("%s build", (build, present) => {
		// The `dist/` rows hold the same answers in a run against the build, where `dist/lib/` is the loaded tree;
		// there is nothing to run them against until the build has made one.
		describe.skipIf(!present)("the rows", () => {
			it.each(SCENARIOS)(`answers as the untouched copy does after the %s change (${build})`, (scenario) => {
				const { status, out } = runChild(scenario, build);
				expect(out).not.toBeNull();
				expect(status).toBe(0);
				expect(out.scenario).toBe(scenario);
				expect(out.build).toBe(build);
				for (const [key, expected] of Object.entries(EXPECTED[scenario])) expect(out[key]).toEqual(expected);
			});
		});
	});
});

describe("the lean walk's shorthand > eval'd code naming a file of slothlet's own (#1756)", () => {
	/** The frame walk, read once the suite's instance graph has run: the walk takes vitest's record of the files its
	 * runner compiled when it loads (#714). @type {{runtime_captureFrames: Function, toComparablePath: Function}|null} */
	let walk = null;

	/** The `sourceURL` comment the eval'd code is compiled with, naming the context manager's file. @type {string|null} */
	let evaluatedSource = null;

	/** The context manager's file, as the copy this run holds, and as the walk names it. @type {string|null} */
	let compiledPath = null;

	beforeAll(async () => {
		walk = await import("#handlers/frame-placement");
		const contextAsync = path.join(walk.FRAMEWORK_DIR, "lib/handlers/context-async.mjs");
		compiledPath = walk.toComparablePath(contextAsync);
		evaluatedSource = `//# sourceURL=${pathToFileURL(contextAsync).href}`;
	});

	it("is not given the shorthand: the frame is read as the evaluated code it is", () => {
		const compiled = (0, eval)(
			`(function evaldUnderFrameworkName (captureFrames, record) { return record(captureFrames(24)); })\n${evaluatedSource}`
		);
		let full = null;
		let lean = null;
		compiled(walk.runtime_captureFrames, (capture) => {
			full = [...capture];
			lean = [...capture.lean()];
		});
		const frame = full.find((candidate) => candidate.path === compiledPath);
		expect(frame?.evaluated).toBe(true);
		const leanFrame = lean.find((candidate) => candidate.path === compiledPath);
		expect(leanFrame?.evaluated).toBe(true);
	});
});
