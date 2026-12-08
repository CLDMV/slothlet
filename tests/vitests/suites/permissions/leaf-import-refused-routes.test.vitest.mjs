/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/leaf-import-refused-routes.test.vitest.mjs
 *	@Date: 2026-12-07T04:40:59-08:00 (1796647259)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-07T04:51:25-08:00 (1796647885)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A leaf file stays refused to module code however the import names it, through a symlinked base, after a reload, and through CommonJS.
 *
 * @description
 * Fixture `api_test_leaf_import_routes`. The refusal MODULE_LEAF_IMPORT_REFUSED (see `leaf-import-refused.test.vitest.mjs`) holds
 * when the import names the leaf file with a query string, a hash, an absolute path or a file: URL, when the api base folder is
 * reached through a symlink (the import naming the real path or the linked one), after `api.slothlet.reload()` and
 * `api.slothlet.api.reload(path)`, and for a CommonJS leaf that calls `require()` on another leaf file or reads that file's
 * `require.cache` entry.
 *
 * @module tests/vitests/suites/permissions/leaf-import-refused-routes
 */
import { describe, it, expect, afterEach, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve(process.cwd(), "api_tests/api_test_leaf_import_routes");
const CASES = path.join(FIXTURE, "api", "cases");
const REFUSED = "MODULE_LEAF_IMPORT_REFUSED";

/** One configuration per mode and runtime of the shared matrix. */
const CONFIGS = [];
for (const entry of getMatrixConfigs()) {
	const { mode, runtime } = entry.config;
	if (!CONFIGS.some((c) => c.mode === mode && c.runtime === runtime)) CONFIGS.push({ mode, runtime });
}

/** Where the symlinked base lives: a folder of this run under the repo's tmp/. */
let SCRATCH;
let LINKED_BASE;

beforeAll(() => {
	const root = path.resolve(process.cwd(), "tmp");
	fs.mkdirSync(root, { recursive: true });
	SCRATCH = fs.mkdtempSync(path.join(root, "leaf-import-routes-"));
	LINKED_BASE = path.join(SCRATCH, "linked-base");
	fs.symlinkSync(path.join(CASES, "reach"), LINKED_BASE, "dir");
});

afterAll(() => {
	if (SCRATCH) fs.rmSync(SCRATCH, { recursive: true, force: true });
});

/**
 * Every error in a chain of causes.
 * @param {*} error - What was thrown.
 * @returns {Array<*>} The error and its causes.
 */
function chain(error) {
	const list = [];
	for (let at = error; at && list.length < 10; at = at.cause) list.push(at);
	return list;
}

/**
 * The refusal in a chain of causes, or null.
 * @param {*} error - What was thrown.
 * @returns {*} The refusal.
 */
const refusalOf = (error) => chain(error).find((e) => e?.code === REFUSED) ?? null;

/**
 * The outcome of a call: its value, or the refusal it threw, or the code of what else it threw.
 * @param {function(): *} fn - The call.
 * @returns {Promise<{value?: *, refused?: *, top?: string, code?: string}>} The outcome.
 */
async function outcome(fn) {
	try {
		return { value: await fn() };
	} catch (error) {
		const refused = refusalOf(error);
		return refused ? { refused, top: error.code } : { code: error?.code ?? String(error?.message ?? error) };
	}
}

/**
 * The slothlet options for a configuration and a base folder.
 * @param {object} config - The configuration.
 * @param {string} base - The base folder.
 * @returns {object} The options.
 */
const options = (config, base) => ({ base, mode: config.mode, runtime: config.runtime, silent: true });

/**
 * Whether a refusal names the importing file and the leaf file.
 * @param {*} refused - The refusal.
 * @param {string} importer - The end of the importer's path.
 * @param {string} leaf - The end of the leaf file's path.
 * @returns {void}
 */
function expectNames(refused, importer, leaf) {
	const message = String(refused.message).replace(/\\/g, "/");
	expect(message).toContain(importer);
	expect(message).toContain(leaf);
}

const TARGET = path.join(CASES, "reach", "target", "t.mjs");

/**
 * The specifiers the reach importer (importer/run.mjs, beside target/t.mjs) is handed, each naming the same leaf file.
 * @type {Array<{name: string, spec: function(): string}>}
 */
const SPECS = [
	{ name: "a relative specifier", spec: () => "../target/t.mjs" },
	{ name: "a relative specifier with a query string", spec: () => "../target/t.mjs?x=1" },
	{ name: "a relative specifier with a hash", spec: () => "../target/t.mjs#h" },
	{ name: "a relative specifier with a query string and a hash", spec: () => "../target/t.mjs?x=1#h" },
	{ name: "an absolute path", spec: () => TARGET },
	{ name: "an absolute path with a query string", spec: () => `${TARGET}?x=1` },
	{ name: "an absolute path with a hash", spec: () => `${TARGET}#h` },
	{ name: "a file: URL", spec: () => pathToFileURL(TARGET).href },
	{ name: "a file: URL with a query string", spec: () => `${pathToFileURL(TARGET).href}?x=1` },
	{ name: "a file: URL with a hash", spec: () => `${pathToFileURL(TARGET).href}#h` }
];

describe.each(CONFIGS)("Permissions > a leaf file stays refused by every route > $mode/$runtime", (config) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	for (const folder of ["query-static", "hash-static"]) {
		it(`refuses a static import naming the leaf file with ${folder === "query-static" ? "a query string" : "a hash"}`, async () => {
			const built = await outcome(() => slothlet(options(config, path.join(CASES, folder))));
			if (config.mode === "eager") {
				expect(built.refused, "the eager build fails with the refusal as a cause").toBeTruthy();
				expect(built.top).toBe("MODULE_IMPORT_FAILED");
				expectNames(built.refused, `${folder}/importer/run.mjs`, `${folder}/target/t.mjs`);
				return;
			}
			api = built.value;
			const called = await outcome(() => api.importer.run());
			expect(called.refused, "the folder holding the importer fails as it loads").toBeTruthy();
			expectNames(called.refused, `${folder}/importer/run.mjs`, `${folder}/target/t.mjs`);
			expect(api.slothlet.node(api.unrelated).materialized, "no other folder is built").toBe(false);
		});
	}

	for (const entry of SPECS) {
		it(`refuses a dynamic import() naming the leaf file by ${entry.name}`, async () => {
			api = await slothlet(options(config, path.join(CASES, "reach")));
			const called = await outcome(() => api.importer.run(entry.spec()));
			expect(called.refused, `got ${JSON.stringify(called.value ?? called.code)}`).toBeTruthy();
			expectNames(called.refused, "importer/run.mjs", "reach/target/t.mjs");
		});
	}

	it("lets the host import the leaf file by the same specifiers", async () => {
		api = await slothlet(options(config, path.join(CASES, "reach")));
		for (const entry of SPECS.filter((s) => !s.name.startsWith("a relative"))) {
			expect((await import(/* @vite-ignore */ entry.spec())).value, entry.name).toBe("t");
		}
	});

	it("refuses an import naming the real path when the base folder is a symlink", async () => {
		api = await slothlet(options(config, LINKED_BASE));
		for (const spec of ["../target/t.mjs", TARGET, pathToFileURL(TARGET).href, `${TARGET}?x=1`]) {
			const called = await outcome(() => api.importer.run(spec));
			expect(called.refused, `got ${JSON.stringify(called.value ?? called.code)} for ${spec}`).toBeTruthy();
			expectNames(called.refused, "importer/run.mjs", "target/t.mjs");
		}
	});

	it("refuses an import naming the symlinked path when the base folder is a symlink", async () => {
		api = await slothlet(options(config, LINKED_BASE));
		const linked = path.join(LINKED_BASE, "target", "t.mjs");
		for (const spec of [linked, pathToFileURL(linked).href, `${linked}?x=1`, `${pathToFileURL(linked).href}#h`]) {
			const called = await outcome(() => api.importer.run(spec));
			expect(called.refused, `got ${JSON.stringify(called.value ?? called.code)} for ${spec}`).toBeTruthy();
			expectNames(called.refused, "importer/run.mjs", "target/t.mjs");
		}
	});

	it("refuses the same import after api.slothlet.reload()", async () => {
		api = await slothlet(options(config, path.join(CASES, "reach")));
		expect((await outcome(() => api.importer.run("../target/t.mjs"))).refused).toBeTruthy();
		await api.slothlet.reload();
		for (const entry of SPECS) {
			const called = await outcome(() => api.importer.run(entry.spec()));
			expect(called.refused, `after reload, ${entry.name}: got ${JSON.stringify(called.value ?? called.code)}`).toBeTruthy();
			expectNames(called.refused, "importer/run.mjs", "reach/target/t.mjs");
		}
	});

	it("refuses the same import after api.slothlet.api.reload(path)", async () => {
		api = await slothlet(options(config, path.join(CASES, "reach")));
		expect((await outcome(() => api.importer.run("../target/t.mjs"))).refused).toBeTruthy();
		for (const target of [".", "importer", "target"]) {
			await api.slothlet.api.reload(target);
			for (const entry of SPECS) {
				const called = await outcome(() => api.importer.run(entry.spec()));
				expect(called.refused, `after reload("${target}"), ${entry.name}: got ${JSON.stringify(called.value ?? called.code)}`).toBeTruthy();
				expectNames(called.refused, "importer/run.mjs", "reach/target/t.mjs");
			}
		}
	});

	it("refuses an api.add() mount's import after api.slothlet.api.reload(path) of the mount", async () => {
		api = await slothlet(options(config, path.join(CASES, "clean")));
		const mount = path.join(FIXTURE, "api", "mounts", "reach");
		await api.slothlet.api.add("added", mount);
		const spec = path.join(mount, "target", "t.mjs");
		expect((await outcome(() => api.added.importer.run(spec))).refused).toBeTruthy();
		await api.slothlet.api.reload("added");
		for (const s of ["../target/t.mjs", "../target/t.mjs?x=1", spec, pathToFileURL(spec).href]) {
			const called = await outcome(() => api.added.importer.run(s));
			expect(called.refused, `after reload("added"), ${s}: got ${JSON.stringify(called.value ?? called.code)}`).toBeTruthy();
			expectNames(called.refused, "reach/importer/run.mjs", "reach/target/t.mjs");
		}
	});

	it("refuses a static import with a query string again after api.slothlet.reload()", async () => {
		const built = await outcome(() => slothlet(options(config, path.join(CASES, "query-static"))));
		if (config.mode === "eager") {
			expect(built.refused, "the eager build fails with the refusal as a cause").toBeTruthy();
			expect(built.top).toBe("MODULE_IMPORT_FAILED");
			expectNames(built.refused, "query-static/importer/run.mjs", "query-static/target/t.mjs");
			return;
		}
		api = built.value;
		expect((await outcome(() => api.importer.run())).refused).toBeTruthy();
		const reloaded = await outcome(() => api.slothlet.reload());
		if (reloaded.refused) {
			expect(["MODULE_IMPORT_FAILED", REFUSED], "the reload fails with the refusal as a cause").toContain(reloaded.top);
			expectNames(reloaded.refused, "query-static/importer/run.mjs", "query-static/target/t.mjs");
		} else {
			expect(reloaded.code, "the reload throws nothing but the refusal").toBeUndefined();
		}
		const called = await outcome(() => api.importer.run());
		expect(called.refused, "the import is refused after the reload").toBeTruthy();
		expectNames(called.refused, "query-static/importer/run.mjs", "query-static/target/t.mjs");
	});

	it("lets a leaf import a lib file after a reload", async () => {
		api = await slothlet(options(config, path.join(CASES, "clean")));
		expect(await api.importer.run()).toBe("lib");
		await api.slothlet.reload();
		expect(await api.importer.run()).toBe("lib");
	});
});

describe.each(CONFIGS)("Permissions > a CommonJS leaf cannot read another leaf file > $mode/$runtime", (config) => {
	let api;
	const TARGET_CJS = path.join(CASES, "reach-cjs", "target", "t.cjs");

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	it("refuses require() of another leaf file", async () => {
		api = await slothlet(options(config, path.join(CASES, "reach-cjs")));
		for (const spec of ["../target/t.cjs", TARGET_CJS]) {
			const called = await outcome(() => api.importer.run(spec));
			expect(called.refused, `got ${JSON.stringify(called.value ?? called.code)} for ${spec}`).toBeTruthy();
			expectNames(called.refused, "importer/run.cjs", "target/t.cjs");
		}
	});

	it("holds no require.cache entry for another leaf file once slothlet has loaded it", async () => {
		api = await slothlet(options(config, path.join(CASES, "reach-cjs")));
		expect(await api.target.t.value, "slothlet has loaded the file").toBe("t");
		expect(await api.importer.cached(TARGET_CJS), "no raw exports").toBeUndefined();
		expect(await api.importer.entry(TARGET_CJS), "no entry").toBe(false);
	});
});
