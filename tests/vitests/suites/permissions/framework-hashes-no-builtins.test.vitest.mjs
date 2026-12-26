/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/framework-hashes-no-builtins.test.vitest.mjs
 *	@Date: 2026-12-23T00:00:00-08:00 (1798012800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T00:00:00-08:00 (1798012800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The file that holds the list of slothlet's own files loads in a process whose `process` has no
 * `getBuiltinModule`, and calls the member with `process` as its receiver where there is one (#2289).
 *
 * @description
 * Each row loads the file in a child process of its own: the source file, and the file the build generates (made here
 * from the generator into a small folder of its own, so the rows run whether or not `dist/` exists). Without the
 * member the file loads with an empty list in the source file and the build's data list in the generated one; with a
 * member that reads `this`, the source file reads the tree as it does everywhere else.
 *
 * @module tests/vitests/suites/permissions/framework-hashes-no-builtins
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const SRC_FILE = path.join(ROOT, "src", "lib", "helpers", "framework-hashes.mjs");
const HOST_FILE = path.join(ROOT, "src", "lib", "helpers", "framework-hashes-host.mjs");
const GENERATOR = path.join(ROOT, "tools", "build", "build-framework-hashes.mjs");

/** The member of `process` the child puts in place before it loads the file. */
const MEMBERS = {
	none: "delete process.getBuiltinModule;",
	receiver:
		"const real = process.getBuiltinModule; Object.defineProperty(process, 'getBuiltinModule', { configurable: true, writable: true, value: function (id) { if (this !== process) throw new TypeError('no receiver'); return real.call(process, id); } });"
};

let work;
let builtFile;

beforeAll(() => {
	const scratch = path.join(ROOT, "tmp");
	fs.mkdirSync(scratch, { recursive: true });
	work = fs.mkdtempSync(path.join(scratch, "framework-hashes-no-builtins-"));
	const helpers = path.join(work, "dist", "lib", "helpers");
	fs.mkdirSync(helpers, { recursive: true });
	fs.copyFileSync(HOST_FILE, path.join(helpers, "framework-hashes-host.mjs"));
	fs.writeFileSync(path.join(work, "dist", "lib", "other.mjs"), "export const other = 1;\n");
	const made = spawnSync(process.execPath, [GENERATOR, path.join(work, "dist")], { encoding: "utf8" });
	if (made.status !== 0) throw new Error(`the generator failed: ${made.stdout}${made.stderr}`);
	builtFile = path.join(helpers, "framework-hashes.mjs");
});

afterAll(() => {
	if (work) fs.rmSync(work, { recursive: true, force: true });
});

/**
 * Load a file of the split in a child process with a member of `process` in place, and read what it holds.
 * @param {string} file - The file.
 * @param {string} member - The key of the member in {@link MEMBERS}.
 * @returns {{status: number|null, out: object|null, err: string}} The child's exit status, its line, and its stderr.
 */
function load(file, member) {
	const code = `${MEMBERS[member]} const m = await import(${JSON.stringify(pathToFileURL(file).href)}); console.log(JSON.stringify({ size: m.frameworkHashList().size }));`;
	const child = spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8" });
	const lines = child.stdout.trim().split("\n");
	const out = lines[lines.length - 1] === "" ? null : JSON.parse(lines[lines.length - 1]);
	return { status: child.status, out, err: child.stderr };
}

describe("framework-hashes > the process has no getBuiltinModule", () => {
	it("loads the source file with an empty list", () => {
		const { status, out, err } = load(SRC_FILE, "none");
		expect(err).toBe("");
		expect(status).toBe(0);
		expect(out).toEqual({ size: 0 });
	});

	it("loads the generated file with the build's list", () => {
		const { status, out, err } = load(builtFile, "none");
		expect(err).toBe("");
		expect(status).toBe(0);
		expect(out.size).toBeGreaterThan(0);
	});
});

describe("framework-hashes > getBuiltinModule reads its receiver", () => {
	it("reads the tree through the source file", () => {
		const { status, out, err } = load(SRC_FILE, "receiver");
		expect(err).toBe("");
		expect(status).toBe(0);
		expect(out.size).toBeGreaterThan(100);
	});

	it("loads the generated file", () => {
		const { status, out, err } = load(builtFile, "receiver");
		expect(err).toBe("");
		expect(status).toBe(0);
		expect(out.size).toBeGreaterThan(0);
	});
});
