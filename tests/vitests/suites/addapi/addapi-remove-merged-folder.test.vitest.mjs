/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/addapi/addapi-remove-merged-folder.test.vitest.mjs
 *	@Date: 2026-12-05T20:03:17-08:00 (1796529797)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:15-08:00 (1798825395)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview Removing a module whose folder merged under another module's function leaf keeps the
 * function (#596).
 *
 * @description
 * A module adds a folder whose path lands on a FUNCTION leaf another module created (`ns.x`, a
 * function): the folder's children merge onto the function as members. Removing the merging module
 * must take back only what it added — `ns.x.b` goes, and `ns.x` stays the creating module's function,
 * callable and returning its own value. The mirror case where the path's creator composed a FOLDER
 * (`ns.x` a namespace) already behaves this way and stays green. Covered for removals by moduleID, in
 * eager and lazy mode.
 *
 * Runs across the full matrix (eager/lazy × async/live × hooks on/off).
 *
 * @module tests/vitests/suites/addapi/addapi-remove-merged-folder
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, afterEach, beforeAll, afterAll, vi } from "vitest";
import path from "node:path";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

// Instance creation plus two adds and a remove can exceed the default hook/test timeout on a loaded machine.
vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Fixture folders, created next to this test file and removed after the run. `base` stays empty —
// the modules are mounted onto the api with add(), as the issue's repro does.
const testDir = path.join(__dirname, "temp-596-merged-folder");
const baseDir = path.join(testDir, "base");

/**
 * The function-leaf creator: `ns/ns.mjs` composes `ns.x` as a plain exported function.
 */
const FN_CREATOR = "fn-creator";

/**
 * The folder creator: `ns/x/a.mjs` composes `ns.x` as a namespace holding `a`.
 */
const FOLDER_CREATOR = "folder-creator";

/**
 * The merging module: `ns/x/b.mjs` merges `b` under whatever sits at `ns.x`.
 */
const MERGER = "merger";

/**
 * Create the fixture folders the suite mounts.
 * @returns {Promise<void>}
 */
async function setupFixtures() {
	await fs.rm(testDir, { recursive: true, force: true });
	await fs.mkdir(baseDir, { recursive: true });
	await fs.mkdir(path.join(testDir, FN_CREATOR, "ns"), { recursive: true });
	await fs.mkdir(path.join(testDir, FOLDER_CREATOR, "ns", "x"), { recursive: true });
	await fs.mkdir(path.join(testDir, MERGER, "ns", "x"), { recursive: true });
	await fs.writeFile(path.join(testDir, FN_CREATOR, "ns", "ns.mjs"), 'export function x(){ return "A"; }\n');
	await fs.writeFile(path.join(testDir, FOLDER_CREATOR, "ns", "x", "a.mjs"), 'export function a(){ return "C"; }\n');
	await fs.writeFile(path.join(testDir, MERGER, "ns", "x", "b.mjs"), 'export function b(){ return "B"; }\n');
}

beforeAll(setupFixtures);
afterAll(async () => {
	await fs.rm(testDir, { recursive: true, force: true });
});

for (const { config, name } of getMatrixConfigs()) {
	describe(`Removing a folder merged under a function leaf (#596) > ${name}`, () => {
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

		it("keeps the creator's function and drops only the merged member", async () => {
			api = await createInstance();
			await api.slothlet.api.add([], path.join(testDir, FN_CREATOR), { id: FN_CREATOR });
			await api.slothlet.api.add([], path.join(testDir, MERGER), { id: MERGER });

			// The merge composed pkg-b's folder under the function leaf: both are live before the removal.
			expect(typeof api.ns.x).toBe("function");
			expect(await api.ns.x()).toBe("A");
			expect(typeof api.ns.x.b).toBe("function");
			expect(await api.ns.x.b()).toBe("B");

			await api.slothlet.api.remove(MERGER);

			// The creator's function is still the value at ns.x, and the merger's member is gone.
			expect(typeof api.ns?.x).toBe("function");
			expect(await api.ns.x()).toBe("A");
			expect(api.ns?.x?.b).toBeUndefined();
		});

		it("keeps a folder creator's namespace under the same removal (contrast)", async () => {
			api = await createInstance();
			await api.slothlet.api.add([], path.join(testDir, FOLDER_CREATOR), { id: FOLDER_CREATOR });
			await api.slothlet.api.add([], path.join(testDir, MERGER), { id: MERGER });

			// The same merger under a folder creator: the namespace and its own member survive.
			expect(typeof api.ns.x).toBe("object");
			expect(await api.ns.x.a()).toBe("C");
			expect(await api.ns.x.b()).toBe("B");

			await api.slothlet.api.remove(MERGER);

			expect(typeof api.ns?.x).toBe("object");
			expect(await api.ns.x.a()).toBe("C");
			expect(api.ns?.x?.b).toBeUndefined();
		});
	});
}
