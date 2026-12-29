/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/patches/patched-builtins-carry-nothing.test.vitest.mjs
 *	@Date: 2026-12-01T00:00:00-08:00 (1796112000)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:51:56-08:00 (1798581116)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview The `structuredClone`, `Function.prototype.toString` and `Promise.prototype.then` slothlet installs
 * carry nothing a module's file can read the language's function from, and slothlet takes nothing a replacement carries
 * for the language's function or for a wrapper of its own.
 *
 * @description
 * In this process, a file of a module mounted with `api.slothlet.api.add` reads `Symbol.for("slothlet.clone.original")`,
 * `Symbol.for("slothlet.functionSource.original")` and `Symbol.for("slothlet.promise.originalThen")` off each installed
 * member, and lists the member's own keys that hold a function: it finds none.
 *
 * In a child process (`api_test_patched_builtins/lib/copies.child.mjs`), an instance of this package (copy A) is
 * built; in some rows a file of a module of A's then replaces each of the three members with a pass-through of its own
 * that carries those symbols, naming a middle function that names a planted one; then an instance of a second copy of
 * the package (copy B) is imported and built, so it loads over what is installed then (async runtime; see `CONFIGS`). Each instance clones a node, reads a function node's text and awaits an async leaf:
 * the answers are those of the fixture's file imported as a plain module, and the planted functions are never called.
 * Each copy shuts down; the language's members are back, or, where a module replaced them, the module's replacements
 * stay. The fixture's files import nothing, so the second copy mounts them as the first does.
 * @module tests/vitests/suites/patches/patched-builtins-carry-nothing
 */

import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { isFunctionSourcePatch } from "#helpers/function-source-context";
import { engineThenOf } from "#helpers/promise-context";
import { apiPart } from "../../setup/vitest-helper.mjs";
import { REPO_ROOT } from "../../setup/fixture-packages.mjs";
import { makeTestTmpDir } from "../../setup/test-fixtures-tmp.mjs";

const FIXTURE = path.join(REPO_ROOT, "api_tests", "api_test_patched_builtins");
const BASE = apiPart(FIXTURE);
const PROBE = apiPart(FIXTURE, "probe");
const SYMBOLS = ["slothlet.clone.original", "slothlet.functionSource.original", "slothlet.promise.originalThen"];
const MEMBERS = ["structuredClone", "Function.prototype.toString", "Promise.prototype.then"];
const MARK = "@@PATCHED-BUILTINS-RESULT@@";

const natives = { toString: Function.prototype.toString, then: Promise.prototype.then };

const PERMISSIONS = [
	{ name: "permissions off", permissions: null },
	{ name: "permissions on", permissions: { policy: "allow" } }
];

/** What a member carries when it carries nothing: no symbol read gives a value, and no own key holds a function. */
const NOTHING = {
	read: Object.fromEntries(SYMBOLS.map((name) => [name, "undefined"])),
	own: Object.fromEntries(SYMBOLS.map((name) => [name, "undefined"])),
	functionKeys: []
};

describe.each(
	["eager", "lazy"].flatMap((mode) => ["async", "live"].flatMap((runtime) => PERMISSIONS.map((entry) => ({ mode, runtime, ...entry }))))
)("patched built-ins carry nothing a module's file reads > $mode / $runtime / $name", ({ mode, runtime, permissions }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("gives the file nothing callable under any of the symbols, and slothlet still tells its own wrappers", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
		await api.slothlet.api.add("probe", PROBE, { id: "probe" });
		await api.probe;
		await api.shapes;
		expect(Function.prototype.toString).not.toBe(natives.toString);
		expect(isFunctionSourcePatch(Function.prototype.toString)).toBe(true);
		if (Promise.prototype.then !== natives.then) expect(engineThenOf(Promise.prototype.then)).toBe(natives.then);
		const found = await api.probe.markers();
		expect(Object.keys(found)).toEqual(MEMBERS);
		for (const member of MEMBERS) expect(found[member], member).toEqual(NOTHING);
	});
});

// The async runtime only: on this line a second copy's live-runtime instance does not load its patches
// (MODULE_INTERNAL_NOT_IMPORTABLE from its own patch-declaration), so the live runtime is covered in this process above.
const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	PERMISSIONS.flatMap((entry) =>
		[false, true].map((forge) => ({
			mode,
			runtime: "async",
			...entry,
			forge,
			title: `${mode} / async / ${entry.name} / ${forge ? "a module replaced the members" : "members as installed"}`
		}))
	)
);

/**
 * Run the child for one config and parse its result line.
 * @param {object} input - The child's argument.
 * @returns {Promise<{result: (object|null), status: (number|null), stderr: string}>} The outcome.
 */
function runChild(input) {
	const file = path.join(FIXTURE, "lib", "copies.child.mjs");
	return new Promise((resolve) => {
		const child = spawn(process.execPath, ["--conditions=slothlet-dev", file, JSON.stringify(input)], {
			cwd: REPO_ROOT,
			env: { ...process.env, NODE_OPTIONS: "" }
		});
		let stdout = "";
		let stderr = "";
		const timer = setTimeout(() => child.kill("SIGKILL"), 120000);
		child.stdout.on("data", (chunk) => (stdout += chunk));
		child.stderr.on("data", (chunk) => (stderr += chunk));
		child.on("close", (status) => {
			clearTimeout(timer);
			const line = stdout.split("\n").find((entry) => entry.startsWith(MARK));
			let result;
			try {
				result = line ? JSON.parse(line.slice(MARK.length)) : null;
			} catch {
				result = null;
			}
			resolve({ result, status, stderr });
		});
	});
}

let scratch;
const outcomes = new Map();

beforeAll(async () => {
	scratch = await makeTestTmpDir("patched-builtins-copies");
	const root = path.join(scratch, "slothlet-copy");
	fs.mkdirSync(root, { recursive: true });
	for (const name of ["package.json", "index.mjs", "index.cjs", "src", "dist", "schemas"]) {
		const from = path.join(REPO_ROOT, name);
		if (fs.existsSync(from)) fs.cpSync(from, path.join(root, name), { recursive: true });
	}
	const copyB = pathToFileURL(path.join(root, "index.mjs")).href;
	const queue = [...CONFIGS];
	const lane = async () => {
		for (let config = queue.shift(); config; config = queue.shift()) {
			const { mode, runtime, permissions, forge } = config;
			outcomes.set(config.title, await runChild({ copyB, base: BASE, probe: PROBE, mode, runtime, permissions, forge }));
		}
	};
	await Promise.all([lane(), lane(), lane(), lane()]);
}, 600000);

afterAll(() => {
	if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
});

/**
 * The child's result for a config, or a failure that shows its output.
 * @param {string} title - The config's title.
 * @returns {object} The result.
 */
function resultOf(title) {
	const outcome = outcomes.get(title);
	if (!outcome?.result) throw new Error(`child produced no result (status ${outcome?.status}):\n${outcome?.stderr?.slice(-4000)}`);
	if (outcome.result.error) throw new Error(`child failed:\n${outcome.result.error}`);
	return outcome.result;
}

describe.each(CONFIGS)("two copies over the patched built-ins > $title", ({ title, forge }) => {
	it.each(["A", "B"])("copy %s clones a node, reads a function node's text and awaits a leaf as plain JavaScript", (which) => {
		const { plain, [which]: answers } = resultOf(title);
		expect(answers.clone).toEqual({ value: plain.clone });
		expect(answers.source).toEqual({ value: plain.source });
		expect(answers.awaited).toEqual({ value: plain.awaited });
	});

	it("never calls a function a replacement names under the symbols", () => {
		const result = resultOf(title);
		if (forge) expect(result.forged).toEqual(Object.fromEntries(MEMBERS.map((member) => [member, "installed"])));
		expect(result.planted).toEqual([]);
	});

	if (!forge) {
		it.each(["A", "B"])("gives a file of copy %s's module nothing callable under the symbols", (which) => {
			const { [which]: answers } = resultOf(title);
			expect(Object.keys(answers.markers.value)).toEqual(MEMBERS);
			for (const member of MEMBERS) expect(answers.markers.value[member], member).toEqual(NOTHING);
		});
	}

	it(
		forge
			? "leaves the module's replacements in place once both copies shut down"
			: "puts the language's members back once both copies shut down",
		() => {
			const { wrappedByA, afterShutdown } = resultOf(title);
			expect(wrappedByA.toString).toBe(true);
			expect(afterShutdown).toEqual({ clone: true, toString: true, then: true });
		}
	);
});
