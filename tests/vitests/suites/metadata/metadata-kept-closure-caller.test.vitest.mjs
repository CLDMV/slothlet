/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/metadata/metadata-kept-closure-caller.test.vitest.mjs
 *	@Date: 2026-12-07T00:00:00-08:00 (1796630400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:51:48-08:00 (1798581108)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview metadata.caller() inside a kept callback names the leaf running it (#1157).
 *
 * @description
 * A module hands a closure to another module's registry, which keeps it in its own state; a third
 * module later calls the registry's runner, which runs the kept closure. Inside the closure,
 * `metadata.caller()` is the function that called the current function — the registry's runner, the
 * same caller access checks already resolve from the stack.
 * Runs across the full matrix (eager/lazy × async/live × hooks on/off), permissions on, since that
 * is where the misread surfaced; the answer is the same with them off.
 *
 * @module tests/vitests/suites/metadata/metadata-kept-closure-caller
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach, beforeAll, afterAll, vi } from "vitest";
import path from "node:path";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const testDir = path.join(__dirname, "temp-1157-kept-closure-caller");
const baseDir = path.join(testDir, "base");

/**
 * Create the fixture modules the suite mounts.
 * @returns {Promise<void>}
 */
async function setupFixtures() {
	await fs.rm(testDir, { recursive: true, force: true });
	await fs.mkdir(baseDir, { recursive: true });
	await fs.mkdir(path.join(baseDir, "conv"), { recursive: true });
	await fs.mkdir(path.join(baseDir, "reg"), { recursive: true });
	await fs.mkdir(path.join(baseDir, "other"), { recursive: true });
	await fs.mkdir(path.join(baseDir, "runner"), { recursive: true });
	await fs.writeFile(
		path.join(baseDir, "conv", "conv.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"",
			"export async function store() {",
			'\tconst fn = () => self.slothlet.metadata.caller()?.path.join(".");',
			"\tawait self.reg.register(fn);",
			"\treturn fn;",
			"}",
			"",
			"// A leaf that returns a closure, for the returned-closure shape.",
			"export function returned() {",
			'\treturn () => self.slothlet.metadata.caller()?.path.join(".");',
			"}",
			""
		].join("\n")
	);
	await fs.writeFile(
		path.join(baseDir, "reg", "reg.mjs"),
		[
			"const held = [];",
			"",
			"export function register(fn) {",
			"\theld.push(fn);",
			"}",
			"",
			"export async function runAll() {",
			"\treturn held.splice(0).map((fn) => fn());",
			"}",
			""
		].join("\n")
	);
	await fs.writeFile(
		path.join(baseDir, "other", "other.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"",
			"export async function runRegistry() {",
			"\treturn await self.reg.runAll();",
			"}",
			"",
			"// Runs a closure this leaf was handed by its own caller.",
			"export async function callReturned(fn) {",
			"\treturn await fn();",
			"}",
			""
		].join("\n")
	);
	await fs.writeFile(
		path.join(baseDir, "runner", "runner.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			"",
			"export async function go() {",
			"\tconst fn = await self.conv.returned();",
			"\treturn await self.other.callReturned(fn);",
			"}",
			""
		].join("\n")
	);
}

beforeAll(setupFixtures);
afterAll(async () => {
	await fs.rm(testDir, { recursive: true, force: true });
});

for (const { config, name } of getMatrixConfigs()) {
	describe(`metadata.caller() inside a kept callback names the leaf running it (#1157) > ${name}`, () => {
		let api;

		afterEach(async () => {
			api = await shutdownTestApi(api);
		});

		/**
		 * Create an instance with permissions on.
		 * @returns {Promise<object>} Slothlet API proxy.
		 */
		function createInstance() {
			return slothlet({
				...config,
				base: baseDir,
				silent: true,
				permissions: { policy: "allow" }
			});
		}

		it("a kept closure run by the registry's runner names the runner", async () => {
			api = await createInstance();
			await api.conv.store();

			const result = await api.other.runRegistry();

			// The closure is called by reg.runAll — the leaf whose code runs it, the same caller
			// access checks resolve from the stack.
			expect(result).toEqual(["reg.runAll"]);
		});

		it("a returned closure run by another module's leaf names that leaf", async () => {
			api = await createInstance();

			const result = await api.runner.go();

			// The closure is called by other.callReturned, whatever module called that leaf.
			expect(result).toBe("other.callReturned");
		});

		it("a returned closure run by a leaf the host called names that leaf", async () => {
			api = await createInstance();
			const fn = await api.conv.returned();

			const result = await api.other.callReturned(fn);

			expect(result).toBe("other.callReturned");
		});

		it("a closure the host runs with no leaf running keeps the answer plain host code gets", async () => {
			api = await createInstance();
			const fn = await api.conv.store();

			// No leaf is running: there is no module caller in context, as METADATA.md has it.
			const result = await fn();

			expect(result).toBeUndefined();
		});
	});
}
