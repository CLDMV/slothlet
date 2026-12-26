/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/slothlet-copies.mjs
 *	@Date: 2026-11-30T21:21:10-08:00 (1796102470)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-01T03:03:54-08:00 (1796123034)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Second copies of the package for the multi-copy suites, and the child process they run in.
 *
 * @description
 * {@link makeCurrentCopy} copies this checkout's package (its `package.json`, entry files and the active `src/` or
 * `dist/` tree) into a scratch directory under `tmp/test-fixtures/`, as a second install of the package would sit in
 * another `node_modules`. {@link makeOlderCopy} does the same for the published 3.x package installed under the
 * `slothlet-v3` npm alias, dropping the `slothlet-dev` condition from its `package.json` (the published package has no
 * `src/`; the child runs with that condition on for the current copy). A current copy gets the fixture copied inside
 * it, so the fixture's `@cldmv/slothlet/runtime` import resolves to that copy, by the package's self-reference. The 3.x
 * copy sits in a `node_modules/@cldmv/slothlet` folder with the fixture beside it, as an app with 3.x installed has it:
 * a 3.x copy does not record its package folder with the current copy, so a module inside its package folder is one
 * the current copy cannot tell from the 3.x copy's own files.
 *
 * {@link runChild} runs a fixture child script with `node --conditions=slothlet-dev` and parses its result line.
 * @module tests/vitests/setup/slothlet-copies
 */

import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import { REPO_ROOT } from "./fixture-packages.mjs";
import { makeTestTmpDir } from "./test-fixtures-tmp.mjs";

/** The marker the fixture's child scripts print before their JSON result (`lib/probe.mjs`). */
export const RESULT_MARK = "@@BRAND-COPIES-RESULT@@";

/** The multi-copy fixture. */
export const COPIES_FIXTURE = path.join(REPO_ROOT, "api_tests", "api_test_builtin_brand_copies");

/**
 * Copy one entry when it exists.
 * @param {string} from - Source path.
 * @param {string} to - Destination path.
 * @returns {void}
 */
function copyIfPresent(from, to) {
	if (fs.existsSync(from)) fs.cpSync(from, to, { recursive: true });
}

/**
 * Drop every `slothlet-dev` condition from an `exports`/`imports` tree.
 * @param {*} value - The tree.
 * @returns {*} The tree without it.
 */
function withoutDevCondition(value) {
	if (Array.isArray(value)) return value.map(withoutDevCondition);
	if (value === null || typeof value !== "object") return value;
	const out = {};
	for (const [key, entry] of Object.entries(value)) if (key !== "slothlet-dev") out[key] = withoutDevCondition(entry);
	return out;
}

/**
 * A second copy of this checkout's package, with the fixture inside it.
 * @param {string} label - Scratch directory label.
 * @returns {Promise<{dir: string, root: string, entry: string, fixture: string, dispose: Function}>} `entry` is the
 * copy's `index.mjs` as a file URL; `fixture` the fixture directory inside the copy.
 */
export async function makeCurrentCopy(label) {
	const dir = await makeTestTmpDir(label);
	const root = path.join(dir, "slothlet-copy");
	fs.mkdirSync(root, { recursive: true });
	for (const name of ["package.json", "index.mjs", "index.cjs", "src", "dist", "schemas"]) {
		copyIfPresent(path.join(REPO_ROOT, name), path.join(root, name));
	}
	const fixture = path.join(root, "fixture");
	fs.cpSync(COPIES_FIXTURE, fixture, { recursive: true });
	return {
		dir,
		root,
		entry: pathToFileURL(path.join(root, "index.mjs")).href,
		fixture,
		dispose: () => fs.rmSync(dir, { recursive: true, force: true })
	};
}

/**
 * A copy of the published 3.x package (npm alias `slothlet-v3`), installed at `node_modules/@cldmv/slothlet` in a
 * scratch app directory with its own `package.json`, with the fixture beside it there (so the fixture's runtime import
 * resolves to the 3.x copy).
 * @param {string} label - Scratch directory label.
 * @returns {Promise<{dir: string, root: string, entry: string, fixture: string, dispose: Function}>} As {@link makeCurrentCopy}.
 */
export async function makeOlderCopy(label) {
	const source = path.join(REPO_ROOT, "node_modules", "slothlet-v3");
	const dir = await makeTestTmpDir(label);
	const root = path.join(dir, "node_modules", "@cldmv", "slothlet");
	fs.mkdirSync(root, { recursive: true });
	for (const name of ["index.mjs", "index.cjs", "dist", "schemas"]) copyIfPresent(path.join(source, name), path.join(root, name));
	const manifest = JSON.parse(fs.readFileSync(path.join(source, "package.json"), "utf8"));
	manifest.exports = withoutDevCondition(manifest.exports);
	if (manifest.imports) manifest.imports = withoutDevCondition(manifest.imports);
	fs.writeFileSync(path.join(root, "package.json"), JSON.stringify(manifest, null, "\t"));
	// The app's own manifest: without one, the nearest package scope above the fixture is this checkout's, and the
	// fixture's `@cldmv/slothlet/runtime` import would resolve to the current copy, by that package's self-reference.
	fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "slothlet-older-app", private: true }, null, "\t"));
	const fixture = path.join(dir, "fixture");
	fs.cpSync(COPIES_FIXTURE, fixture, { recursive: true });
	return {
		dir,
		root,
		entry: pathToFileURL(path.join(root, "index.mjs")).href,
		fixture,
		dispose: () => fs.rmSync(dir, { recursive: true, force: true })
	};
}

/**
 * Run one of the fixture's child scripts and parse its result line.
 * @param {string} script - The script's file name under the fixture's `lib/`.
 * @param {object} input - The JSON argument.
 * @param {{gc?: boolean, timeout?: number}} [options] - `gc` adds `--expose-gc`.
 * @returns {Promise<{result: (object|null), status: (number|null), stdout: string, stderr: string}>} The outcome.
 */
export function runChild(script, input, { gc = false, timeout = 120000 } = {}) {
	const file = path.join(COPIES_FIXTURE, "lib", script);
	const argv = ["--conditions=slothlet-dev", ...(gc ? ["--expose-gc"] : []), file, JSON.stringify(input)];
	return new Promise((resolve) => {
		const child = spawn(process.execPath, argv, { cwd: REPO_ROOT, env: { ...process.env, NODE_OPTIONS: "" } });
		let stdout = "";
		let stderr = "";
		const timer = setTimeout(() => child.kill("SIGKILL"), timeout);
		child.stdout.on("data", (chunk) => (stdout += chunk));
		child.stderr.on("data", (chunk) => (stderr += chunk));
		child.on("close", (status) => {
			clearTimeout(timer);
			const line = stdout.split("\n").find((entry) => entry.startsWith(RESULT_MARK));
			let result;
			try {
				result = line ? JSON.parse(line.slice(RESULT_MARK.length)) : null;
			} catch {
				result = null;
			}
			resolve({ result, status, stdout, stderr });
		});
	});
}

/**
 * Run several children, at most `limit` at a time, keeping input order.
 * @param {Array<[string, object, object?]>} jobs - `[script, input, options]` per child.
 * @param {number} [limit=3] - How many at once.
 * @returns {Promise<Array<object>>} The outcomes, in order.
 */
export async function runChildren(jobs, limit = 3) {
	const out = new Array(jobs.length);
	let nextIndex = 0;
	const lane = async () => {
		while (nextIndex < jobs.length) {
			const index = nextIndex++;
			const [script, input, options] = jobs[index];
			out[index] = await runChild(script, input, options);
		}
	};
	await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, lane));
	return out;
}
