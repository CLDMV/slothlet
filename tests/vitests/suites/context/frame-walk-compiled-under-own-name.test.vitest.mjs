/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/frame-walk-compiled-under-own-name.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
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
 * @fileoverview Code compiled with `vm` under a file name of slothlet's own is read by the frame walk as evaluated
 * code, not as a frame of slothlet's own (#1756).
 *
 * @description
 * The walk passes over slothlet's own frames by their path and what they enter. The path alone does not decide
 * that: a script compiled under the file name of one of slothlet's own files (`vm.runInThisContext` with
 * `filename`) runs in a script of its own, whose hash is none the file's code is known to run in, and the walk
 * reads it as the evaluated code it is. The rows here hold the walk's decision under vitest for a script compiled
 * under `handlers/context-async.mjs` — a file whose compile vitest's runner recorded before the walk loaded
 * (#714) — and the controls: a frame of slothlet's own is still passed over by its path and what it enters, and the
 * async context manager's own frames on the stack of a call are still passed over, their scripts being the file's
 * own.
 *
 * In plain Node the file on disk holds the source that runs (#597), so the decision holds there for every file of
 * slothlet's own, `handlers/api-manager.mjs` — which each instance loads after slothlet has loaded, and which the
 * runner has no record of under vitest (#714) — included: `api_test_1756_compiled_under_own_name` runs the issue's
 * own shape in a child process, and this suite reads its lines.
 *
 * @module tests/vitests/suites/context/frame-walk-compiled-under-own-name
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const require = createRequire(import.meta.url);
const SLOTHLET_SRC = path.dirname(require.resolve("@cldmv/slothlet/package.json"));
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");

/**
 * The context manager's file, as the copy this run holds: read with the walk in `beforeAll`, since the folder it is
 * in is `src/` in an ordinary run and `dist/` in a run against the build.
 * @type {string|null}
 */
let CONTEXT_ASYNC = null;
const SCRIPT = path.join(ROOT, "api_tests", "api_test_1756_compiled_under_own_name", "run.mjs");

/** A wrapper `enterCall` runs its function under: no leaf's, so the frame it enters is the walk's own entry. */
const DUMMY_WRAPPER = { ____slothletInternal: { impl: () => 1 } };

/** The lines the plain Node child prints its results as. */
const RESULT_LINES = ["COMPILED-UNDER-OWN-API-MANAGER", "COMPILED-UNDER-OWN-CONTEXT-ASYNC", "OWN-FRAMES", "WHO-ANSWER", "EDITED-LATE"];

/** What the child's edited-file probe answers when the load-time check ran: the refusal (#1756, #2111). */
const EDITED_REFUSED = { ok: false, code: "SLOTHLET_UPGRADED_ON_DISK" };

/** The child's printed results, by line name, read while the describes are collected: the probe's line gates both
 * describes, so a run whose check is inert fails every row here. @type {Record<string, unknown>} */
const lines = {};

/**
 * The frame walk, read once an instance has loaded slothlet's own graph: the walk takes vitest's record of the
 * files its runner compiled when it loads (#714), which holds `handlers/context-async.mjs` only once that graph
 * has run — the entry loads it by dynamic import, so the walk is read after an instance is built here.
 * @type {{enterCall: Function, isFrameworkPath: Function, runtime_captureFrames: Function, toComparablePath: Function}|null}
 */
let walk = null;

/** The file's path as the walk names it, read with the walk. */
let compiledPath = null;

/**
 * The environment for the plain Node child: this worker's, without the variables that tell a process it is a
 * vitest worker.
 * @returns {Record<string, string>} The environment.
 */
function childEnv() {
	const env = { ...process.env };
	for (const key of Object.keys(env)) if (key.startsWith("VITEST") || key === "TINYPOOL_WORKER_ID") delete env[key];
	if (!fs.existsSync(path.join(SLOTHLET_SRC, "src", "slothlet.mjs"))) {
		// A run against the build: the vitest config's `slothlet-dev` condition is stripped from `NODE_OPTIONS` the
		// way `tests/test-conditional.mjs` strips it, so the child's imports resolve to `dist/`.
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
	return env;
}

describe("frame walk > code compiled under a file name of slothlet's own (#1756)", () => {
	let api = null;
	let dir = null;

	beforeAll(async () => {
		// The child's probe gates this describe as well: the load-time check's refusal of a file of slothlet's own
		// edited on the disk after the instance was built is what every row here sits on the check for (#1756,
		// #2111).
		expect(lines["EDITED-LATE"]).toMatchObject(EDITED_REFUSED);
		dir = fs.mkdtempSync(path.join(os.tmpdir(), "slothlet-compiled-under-own-name-"));
		fs.mkdirSync(path.join(dir, "node_modules", "@cldmv"), { recursive: true });
		fs.symlinkSync(SLOTHLET_SRC, path.join(dir, "node_modules", "@cldmv", "slothlet"), "dir");
		fs.mkdirSync(path.join(dir, "ns"));
		fs.writeFileSync(
			path.join(dir, "ns", "probe.mjs"),
			'import { self } from "@cldmv/slothlet/runtime";\n' +
				"export async function probe(run) {\n" +
				'  const call = run("call");\n' +
				"  let add = null;\n" +
				'  await self.slothlet.api.add("extra", { get marker() { add = run("add"); return 1; } });\n' +
				"  return { call, add };\n" +
				"}\n"
		);
		api = await slothlet({ base: dir, silent: true });
		walk = await import("#handlers/frame-placement");
		CONTEXT_ASYNC = path.join(walk.FRAMEWORK_DIR, "lib/handlers/context-async.mjs");
		compiledPath = walk.toComparablePath(CONTEXT_ASYNC);
	}, 60000);

	afterAll(async () => {
		await api?.shutdown();
		api = null;
		if (dir) fs.rmSync(dir, { recursive: true, force: true });
		dir = null;
	});

	it("reads a script compiled under handlers/context-async.mjs's name as evaluated code", () => {
		const compiled = vm.runInThisContext("(function compiledUnderSlothletName (captureFrames, record) { record(captureFrames(24)); })", {
			filename: CONTEXT_ASYNC
		});
		let full = null;
		let lean = null;
		compiled(walk.runtime_captureFrames, (capture) => {
			full = [...capture];
			lean = [...capture.lean()];
		});
		const frame = full.find((candidate) => candidate.path === compiledPath);
		expect(frame?.evaluated).toBe(true);
		// The lean walk does not name it a frame of slothlet's own: whatever it holds for the path is the evaluated
		// frame itself, not a shorthand one.
		const leanFrame = lean.find((candidate) => candidate.path === compiledPath);
		expect(leanFrame?.evaluated).toBe(true);
	});

	it("still passes over a frame of slothlet's own by its path and what it enters", () => {
		const capture = walk.enterCall(DUMMY_WRAPPER, () => walk.runtime_captureFrames(16), undefined, []);
		const full = [...capture];
		const lean = [...capture.lean()];
		const entered = lean.find((frame) => frame.enter === "call");
		expect(walk.isFrameworkPath(entered.path)).toBe(true);
		const own = full.find((frame) => frame.path === entered.path && frame.enter === "call");
		expect(own?.evaluated).toBe(false);
	});

	it("still passes over the async context manager's own frames on the stack of a call", async () => {
		const probe = await api.ns.probe((at) => {
			const capture = walk.runtime_captureFrames(24);
			return { full: [...capture], lean: [...capture.lean()], at };
		});
		const callFrames = probe.call.full.filter((frame) => frame.path === compiledPath);
		expect(probe.call.at).toBe("call");
		expect(callFrames.length).toBeGreaterThan(0);
		expect(callFrames.every((frame) => frame.evaluated === false)).toBe(true);
		expect(probe.call.lean.some((frame) => frame.path === compiledPath)).toBe(true);
	});
});

describe("frame walk > the same code, in plain Node (#1756)", () => {
	// `src/` in an ordinary run, `dist/` in a run against the build: the child resolves what this run holds.
	const flags = fs.existsSync(path.join(SLOTHLET_SRC, "src", "slothlet.mjs")) ? ["--conditions=slothlet-dev"] : [];
	const result = spawnSync(process.execPath, [...flags, SCRIPT], {
		cwd: ROOT,
		env: childEnv(),
		encoding: "utf8",
		timeout: 120000
	});

	/** The child's printed results, by line name, into the module's shared record: the probe's line gates the
	 * compiled-under-own-name describe as well. */
	for (const line of String(result.stdout).split("\n")) {
		const name = resultLineName(line);
		if (name === null) continue;
		try {
			lines[name] = JSON.parse(line.slice(name.length + 1));
		} catch {
			// Not one of the child's result lines.
		}
	}

	it("runs the plain Node script cleanly", () => {
		expect(result.status).toBe(0);
	});

	it("the load-time check refuses a file of slothlet's own edited on the disk after the instance was built", () => {
		expect(lines["EDITED-LATE"]).toMatchObject(EDITED_REFUSED);
	});

	it("reads a script compiled under handlers/api-manager.mjs's name as evaluated code", () => {
		expect(lines["COMPILED-UNDER-OWN-API-MANAGER"]).toMatchObject({ found: true, evaluated: true, shorthand: false });
	});

	it("reads a script compiled under handlers/context-async.mjs's name as evaluated code", () => {
		expect(lines["COMPILED-UNDER-OWN-CONTEXT-ASYNC"]).toMatchObject({ found: true, evaluated: true, shorthand: false });
	});

	it("still passes over a frame of api-manager.mjs's own, and the context manager's own frames on a call", () => {
		expect(lines["OWN-FRAMES"]).toMatchObject({
			call: { found: true, evaluated: false, shorthand: true },
			add: { ran: true, found: true, evaluated: false, shorthand: true }
		});
	});

	it("the call the compiled code makes goes through with the permission system off", () => {
		expect(lines["WHO-ANSWER"]).toBe("who");
	});
});

/**
 * The result line's name, when the line is one the child printed.
 * @param {string} line - One line of the child's output.
 * @returns {string|null} The name, or null.
 */
function resultLineName(line) {
	for (const name of RESULT_LINES) if (line.startsWith(`${name} `)) return name;
	return null;
}
