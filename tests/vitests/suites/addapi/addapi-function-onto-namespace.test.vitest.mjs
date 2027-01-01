/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/addapi/addapi-function-onto-namespace.test.vitest.mjs
 *	@Date: 2026-12-07T00:00:00-08:00 (1796630400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:13-08:00 (1798825393)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A function leaf added onto a namespace another module created takes the slot (#1159).
 *
 * @description
 * The reverse add order of #596: a module adds a folder `ns/x/b.mjs` first, which creates `ns.x` as a
 * plain namespace holding `b`; a second module then adds `ns/ns.mjs` exporting a function `x`, so a
 * function arrives at `ns.x`. The callable takes the slot whatever the add order (O09): `ns.x` is the
 * second module's function, still carrying `b`. Removing the folder's module resolves the function
 * again from the modules that remain — `ns.x` stays the function and `ns.x.b` goes. Covered in eager
 * and lazy mode.
 *
 * @module tests/vitests/suites/addapi/addapi-function-onto-namespace
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach, beforeAll, afterAll, vi } from "vitest";
import path from "node:path";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

// Instance creation plus two adds and a remove can exceed the default hook/test timeout on a loaded machine.
vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Fixture folders, created next to this test file and removed after the run. `base` stays empty —
// the modules are mounted onto the api with add(), as the issue's repro does.
const testDir = path.join(__dirname, "temp-1159-function-onto-namespace");
const baseDir = path.join(testDir, "base");

/** The folder creator: `ns/x/b.mjs` composes `ns.x` as a namespace holding `b`. */
const FOLDER_CREATOR = "pkg-b";

/** The function creator: `ns/ns.mjs` composes `ns.x` as an exported function. */
const FN_CREATOR = "pkg-a";

/**
 * Create the fixture folders the suite mounts.
 * @returns {Promise<void>}
 */
async function setupFixtures() {
	await fs.rm(testDir, { recursive: true, force: true });
	await fs.mkdir(baseDir, { recursive: true });
	await fs.mkdir(path.join(testDir, FOLDER_CREATOR, "ns", "x"), { recursive: true });
	await fs.mkdir(path.join(testDir, FN_CREATOR, "ns"), { recursive: true });
	await fs.writeFile(path.join(testDir, FOLDER_CREATOR, "ns", "x", "b.mjs"), 'export function b(){ return "B"; }\n');
	await fs.writeFile(path.join(testDir, FN_CREATOR, "ns", "ns.mjs"), 'export function x(){ return "A"; }\n');
}

beforeAll(setupFixtures);

/**
 * Run a call that may throw synchronously or reject, as a promise either way.
 * @param {Function} fn - The call.
 * @returns {Promise<unknown>} Its settled result.
 */
function settle(fn) {
	return Promise.resolve().then(fn);
}

afterAll(async () => {
	await fs.rm(testDir, { recursive: true, force: true });
});

for (const { config, name } of getMatrixConfigs()) {
	describe(`A function leaf takes the slot of a namespace another module created (#1159) > ${name}`, () => {
		let api;

		afterEach(async () => {
			api = await shutdownTestApi(api);
		});

		/**
		 * Create an instance with this suite's matrix config and every mutation enabled.
		 * @returns {Promise<object>} Slothlet API proxy.
		 */
		function createInstance() {
			return slothlet({
				...config,
				base: baseDir,
				silent: true,
				api: {
					...config.api,
					collision: { mode: { initial: "merge", api: "merge" } },
					mutations: { add: true, remove: true, reload: true }
				}
			});
		}

		it("takes the slot after the adds and keeps it after removing the folder's module", async () => {
			api = await createInstance();
			await api.slothlet.api.add([], path.join(testDir, FOLDER_CREATOR), { id: FOLDER_CREATOR });
			await api.slothlet.api.add([], path.join(testDir, FN_CREATOR), { id: FN_CREATOR });

			// The callable takes the slot whatever the add order, and keeps the namespace's child.
			expect(typeof api.ns.x).toBe("function");
			expect(await api.ns.x()).toBe("A");
			expect(typeof api.ns.x.b).toBe("function");
			expect(await api.ns.x.b()).toBe("B");

			await api.slothlet.api.remove(FOLDER_CREATOR);

			// The function is resolved again from the modules that remain: pkg-a's function stays.
			expect(typeof api.ns?.x).toBe("function");
			expect(await api.ns.x()).toBe("A");
			expect(api.ns?.x?.b).toBeUndefined();
		});

		it("a namespace that took a removed module's function no longer holds it", async () => {
			api = await createInstance();
			await api.slothlet.api.add([], path.join(testDir, FOLDER_CREATOR), { id: FOLDER_CREATOR });
			await api.slothlet.api.add([], path.join(testDir, FN_CREATOR), { id: FN_CREATOR });
			const wrapper = resolveWrapper(api.ns.x);
			expect(typeof wrapper.____slothletInternal.adoptedCallableFrom).toBe("function");

			await api.slothlet.api.remove(FN_CREATOR);

			// The node is the plain namespace again, with its children, and no longer holds the function
			// (O09: the callable proxy is kept one-way, so a call fails cleanly).
			expect(typeof api.ns?.x).toBe("function");
			await expect(settle(() => api.ns.x())).rejects.toThrow(/not a function/);
			expect(await api.ns.x.b()).toBe("B");
			expect(wrapper.____slothletInternal.adoptedCallableFrom).toBeNull();
			expect(typeof wrapper.____slothletInternal.impl).toBe("object");
		});
	});
}

for (const { config, name } of getMatrixConfigs()) {
	describe(`A function leaf takes the slot under merge-replace (#1159) > ${name}`, () => {
		let api;

		afterEach(async () => {
			api = await shutdownTestApi(api);
		});

		/**
		 * Create an instance whose api collision mode is merge-replace.
		 * @returns {Promise<object>} Slothlet API proxy.
		 */
		function createInstance() {
			return slothlet({
				...config,
				base: baseDir,
				silent: true,
				api: {
					...config.api,
					collision: { mode: { initial: "merge", api: "merge-replace" } },
					mutations: { add: true, remove: true, reload: true }
				}
			});
		}

		it("takes the slot, keeps the namespace's non-conflicting child, and re-resolves on removal", async () => {
			api = await createInstance();
			await api.slothlet.api.add([], path.join(testDir, FOLDER_CREATOR), { id: FOLDER_CREATOR });
			await api.slothlet.api.add([], path.join(testDir, FN_CREATOR), { id: FN_CREATOR });

			// The incoming function wins the slot, and the namespace's non-conflicting child merges on (O09).
			expect(typeof api.ns.x).toBe("function");
			expect(await api.ns.x()).toBe("A");
			expect(typeof api.ns.x.b).toBe("function");
			expect(await api.ns.x.b()).toBe("B");

			await api.slothlet.api.remove(FOLDER_CREATOR);

			expect(typeof api.ns?.x).toBe("function");
			expect(await api.ns.x()).toBe("A");
			expect(api.ns?.x?.b).toBeUndefined();
		});
	});
}
