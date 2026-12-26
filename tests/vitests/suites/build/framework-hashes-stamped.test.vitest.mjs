/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/build/framework-hashes-stamped.test.vitest.mjs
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
 * @fileoverview The framework hashes step stamps the header on the file it writes (#2331).
 *
 * `build:framework-hashes` runs as the build's last step and writes
 * `dist/lib/helpers/framework-hashes.mjs` itself, so the file must carry the same
 * version watermark and Apache header every other dist file carries, stamped from the
 * license step's own code. The rows build the file into a scratch dist folder and
 * check the header, the list it holds, that a second run writes the same bytes, and
 * that no other file of the scratch dist changed.
 *
 * @module tests/vitests/suites/build/framework-hashes-stamped
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../../../..");
const HOST_FILE = path.join(ROOT, "src", "lib", "helpers", "framework-hashes-host.mjs");
const GENERATOR = path.join(ROOT, "tools", "build", "build-framework-hashes.mjs");
const { name: pkgName, version: pkgVersion } = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const WATERMARK = `/*! ${pkgName} v${pkgVersion} | Apache-2.0 */`;
const APACHE_MARKER = "Licensed under the Apache License, Version 2.0";

let work;
let target;
/** The bytes of every file of the scratch dist before the first run, by path from the dist folder. */
const beforeRun = new Map();

beforeAll(() => {
	const scratch = path.join(ROOT, "tmp");
	fs.mkdirSync(scratch, { recursive: true });
	work = fs.mkdtempSync(path.join(scratch, "framework-hashes-stamped-"));
	const helpers = path.join(work, "dist", "lib", "helpers");
	fs.mkdirSync(helpers, { recursive: true });
	fs.copyFileSync(HOST_FILE, path.join(helpers, "framework-hashes-host.mjs"));
	fs.writeFileSync(path.join(work, "dist", "lib", "other.mjs"), "export const other = 1;\n");
	target = path.join(helpers, "framework-hashes.mjs");
	// The snapshot of the other files is taken before the first run: the row that says no other file changed has to
	// be able to fail.
	for (const file of listFiles(path.join(work, "dist"), "")) beforeRun.set(file, fs.readFileSync(path.join(work, "dist", file)));
	run();
});

afterAll(() => {
	if (work) fs.rmSync(work, { recursive: true, force: true });
});

/**
 * Run the hash generator against the scratch dist.
 * @returns {void}
 */
function run() {
	const made = spawnSync(process.execPath, [GENERATOR, path.join(work, "dist")], { encoding: "utf8" });
	if (made.status !== 0) throw new Error(`the generator failed: ${made.stdout}${made.stderr}`);
}

/**
 * List every file under a folder, as paths from it with `/`.
 * @param {string} folder - The folder.
 * @param {string} prefix - The folder's path from the root being listed.
 * @returns {string[]} The paths.
 */
function listFiles(folder, prefix) {
	const out = [];
	for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
		const at = `${prefix}${entry.name}`;
		if (entry.isDirectory()) out.push(...listFiles(path.join(folder, entry.name), `${at}/`));
		else out.push(at);
	}
	return out;
}

describe("framework-hashes > the file the build writes is stamped", () => {
	it("carries the watermark above the Apache header", () => {
		const text = fs.readFileSync(target, "utf8");
		expect(text.startsWith(WATERMARK), "the watermark is the file's first line").toBe(true);
		expect(text).toContain(APACHE_MARKER);
		expect(text.indexOf(APACHE_MARKER), "the Apache block sits under the watermark").toBeGreaterThan(WATERMARK.length);
	});

	it("holds the list of the other files", () => {
		const text = fs.readFileSync(target, "utf8");
		expect(text).toContain('["lib/helpers/framework-hashes-host.mjs",');
		expect(text).toContain('["lib/other.mjs",');
		expect(text).not.toContain('["lib/helpers/framework-hashes.mjs",');
	});

	it("a second run writes the same file", () => {
		const before = fs.readFileSync(target);
		run();
		expect(fs.readFileSync(target).equals(before), "the stamped file is stable").toBe(true);
	});

	it("no other file of the dist changed", () => {
		for (const file of listFiles(path.join(work, "dist"), "")) {
			if (file === "lib/helpers/framework-hashes.mjs") continue;
			expect(fs.readFileSync(path.join(work, "dist", file)).equals(beforeRun.get(file)), file).toBe(true);
		}
	});

	it("the license step stamps a file when the script runs through a symlink", () => {
		const scratch = fs.mkdtempSync(path.join(ROOT, "tmp", "framework-hashes-symlink-"));
		const link = path.join(scratch, "prepend-license.mjs");
		const dist = path.join(scratch, "dist");
		fs.mkdirSync(dist);
		const plain = path.join(dist, "plain.mjs");
		fs.writeFileSync(plain, "export const plain = 1;\n");
		try {
			// A symlink to the checkout's script: the path the script is invoked by is not the path the module
			// loader reports, and the stamp must still run.
			fs.symlinkSync(path.join(ROOT, "tools", "build", "prepend-license.mjs"), link);
			const made = spawnSync(process.execPath, [link, dist], { encoding: "utf8" });
			if (made.status !== 0) throw new Error(`the license step failed: ${made.stdout}${made.stderr}`);
			const text = fs.readFileSync(plain, "utf8");
			expect(text.startsWith(WATERMARK), "the watermark is the file's first line").toBe(true);
			expect(text).toContain(APACHE_MARKER);
		} finally {
			// The symlink goes, never what it points to.
			fs.rmSync(link, { force: true });
			fs.rmSync(scratch, { recursive: true, force: true });
		}
	});
});
