/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/helpers/instance-imports-other-instance.test.vitest.mjs
 *	@Date: 2026-12-07T04:48:54-08:00 (1796647734)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-07T05:04:50-08:00 (1796648690)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file imports only its own instance's files: a URL naming another instance, written by a file of an
 * instance, is refused with MODULE_INSTANCE_IMPORT_REFUSED in every permission mode, under vite's module runner and
 * under Node's own loader, and the other instance's state is untouched. A module imports another module's lib file
 * within the same instance and shares that instance's copy, and a URL naming the importer's own instance loads that
 * instance's copy.
 *
 * @description
 * Fixture `api_test_other_instance_import`: `first/api` and `second/api` are two instances' base folders; `second/lib`
 * holds the second instance's store; `mount/` is a module mounted into the first instance, whose lib file the first
 * instance's root module imports.
 *
 * @module tests/vitests/suites/helpers/instance-imports-other-instance
 */
import { describe, it, expect } from "vitest";
import path from "node:path";
import { spawnSync } from "node:child_process";
import slothlet from "@cldmv/slothlet";
import { slothletInstanceImports } from "#helpers/instance-imports";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";
import { FIXTURE, runCases } from "../../../../api_tests/api_test_other_instance_import/lib/cases.mjs";

const REFUSED = "MODULE_INSTANCE_IMPORT_REFUSED";

/** One configuration per mode and runtime of the shared matrix. */
const CONFIGS = [];
for (const entry of getMatrixConfigs()) {
	const { mode, runtime } = entry.config;
	if (!CONFIGS.some((c) => c.mode === mode && c.runtime === runtime)) CONFIGS.push({ mode, runtime });
}

/** The permission system's modes: no `permissions` config, on, and disabled. */
const PERMISSIONS = [
	{ name: "off", value: undefined },
	{ name: "on", value: { policy: "allow" } },
	{ name: "disabled", value: { mode: "disabled" } }
];

/**
 * What every run of the cases gives.
 * @param {object} out - The outcomes.
 * @param {string} permissions - The permission mode the instances run in: "off", "on" or "disabled".
 * @param {boolean} [viteRunner=false] - Whether the instances' ES modules run in vite's module runner. A CommonJS
 *   file's `import()` is then loaded by Node itself, which holds a copy of its own of the instance's ES module file
 *   (two module loaders, one copy each), so the CommonJS case checks that its import is the instance's and is not refused.
 * @returns {void}
 */
function expectOutcomes(out, permissions, viteRunner = false) {
	expect(out.distinct).toBe(true);
	expect(out.esmRead).toEqual({ code: REFUSED });
	expect(out.esmWrite).toEqual({ code: REFUSED });
	expect(out.cjsWrite).toEqual({ code: REFUSED });
	// A `data:` module is refused by the permission system's capability rule when it is on, and otherwise imports as the
	// file that imported it.
	expect(out.dataRead).toEqual({ code: permissions === "on" ? "PERMISSION_CAPABILITY_REFUSED" : REFUSED });
	// Code a file compiles from a string: refused by the capability rule when the permission system is on. Vite's module
	// runner gives such code no way to import at all.
	if (permissions === "on") expect(out.compiledRead).toEqual({ code: "PERMISSION_CAPABILITY_REFUSED" });
	else expect(out.compiledRead).toEqual({ code: viteRunner ? "ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING" : REFUSED });
	expect(out.secondAfter).toEqual({ value: "second's own", counter: 1 });
	expect(out.sharedWrite).toEqual({ value: { value: "written by the root module", counter: 1 } });
	expect(out.mountedAfterShared).toEqual({ value: "written by the root module", counter: 1 });
	expect(out.ownWrite).toEqual({ value: { value: "written by URL", counter: 2 } });
	if (viteRunner) {
		expect(out.cjsOwnWrite).toEqual({ value: { value: "written by CommonJS URL", counter: expect.any(Number) } });
		expect(out.mountedAfterOwn).toEqual({ value: "written by URL", counter: 2 });
	} else {
		expect(out.cjsOwnWrite).toEqual({ value: { value: "written by CommonJS URL", counter: 3 } });
		expect(out.mountedAfterOwn).toEqual({ value: "written by CommonJS URL", counter: 3 });
	}
	expect(out.secondFinal).toEqual({ value: "second's own", counter: 1 });
}

describe("instance-imports > a file imports its own instance's files", () => {
	for (const config of CONFIGS)
		for (const permissions of PERMISSIONS)
			it(`${config.mode}/${config.runtime} permissions ${permissions.name}: refuses another instance's file, shares its own`, async () => {
				const out = await runCases((base) =>
					slothlet({
						base,
						mode: config.mode,
						runtime: config.runtime,
						silent: true,
						...(permissions.value ? { permissions: permissions.value } : {})
					})
				);
				expectOutcomes(out, permissions.name, true);
			});

	it("under Node's own loader, in every mode, runtime and permission mode", () => {
		const conditions = process.execArgv.filter((arg) => arg.startsWith("--conditions="));
		const result = spawnSync(process.execPath, [...conditions, path.join(FIXTURE, "lib", "probe.mjs")], {
			encoding: "utf8",
			timeout: 240000
		});
		expect(result.stderr).toBe("");
		const out = JSON.parse(result.stdout);
		const keys = [];
		for (const mode of ["eager", "lazy"])
			for (const runtime of ["async", "live"]) for (const name of ["off", "on", "disabled"]) keys.push(`${mode}/${runtime}/${name}`);
		expect(Object.keys(out).sort()).toEqual(keys.sort());
		for (const key of keys) expectOutcomes(out[key], key.split("/")[2]);
	}, 240000);

	describe("the vite plugin's resolveId, for an import statement", () => {
		const LEAF = "/app/api/tally/tally.mjs?slothlet_instance=abc";
		const resolved = { id: "/app/lib/s.mjs" };
		const context = {
			resolve: async () => resolved
		};

		/**
		 * The outcome of a resolveId call: what it answered, or the code of what it threw.
		 * @param {string} source - The specifier.
		 * @param {string} importer - The importing module's id.
		 * @returns {Promise<{value?: *, code?: string}>} The outcome.
		 */
		const resolve = async (source, importer) => {
			try {
				return { value: await slothletInstanceImports().resolveId.call(context, source, importer, {}) };
			} catch (error) {
				return { code: error?.code };
			}
		};

		it("refuses an instance file's import by a URL naming another instance", async () => {
			expect(await resolve("../../lib/s.mjs?slothlet_instance=other", LEAF)).toEqual({ code: REFUSED });
		});

		it("resolves an instance file's import by a URL naming its own instance, or none", async () => {
			expect((await resolve("../../lib/s.mjs?slothlet_instance=abc", LEAF)).code).toBeUndefined();
			expect((await resolve("../../lib/s.mjs", LEAF)).code).toBeUndefined();
		});

		it("resolves a URL naming an instance that a file of no instance imports", async () => {
			expect((await resolve("./lib/s.mjs?slothlet_instance=other", "/app/host.mjs")).code).toBeUndefined();
		});
	});
});
