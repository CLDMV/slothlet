/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-reports-broken-add.test.vitest.mjs
 *	@Date: 2026-12-11T21:22:56-08:00 (1797052976)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T00:46:21-08:00 (1797065181)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The reloads that re-read an added module's file report it when the file no longer loads (#1336).
 *
 * @description
 * A module mounted with `api.slothlet.api.add()` whose file is then broken (a syntax error, a top-level throw, or a
 * callable `then` export) makes every reload that re-reads that file reject with the coded load failure —
 * `MODULE_IMPORT_FAILED`, or `MODULE_THENABLE_EXPORT` for the `then` export. The reloads that re-read it: by the
 * module's ID, by its path, and the instance reload `api.slothlet.reload()`. The no-argument
 * `api.slothlet.api.reload()` is NOT one of them — it reloads the initially-loaded base modules only (docs/RELOAD.md),
 * so a module mounted at "ext" keeps answering with its old exports there, as documented. The guard row keeps the old
 * copy answering after a reported failure.
 * @module tests/vitests/suites/lifecycle/reload-reports-broken-add
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const BASE = path.join(ROOT, "tmp", "reload-reports-broken-add-base");
// The added module lives OUTSIDE the base tree: an eager instance's initial build scans the base and would import
// the broken file itself, which is not the shape under test — the rows break only the file the add mounted.
const EXT = path.join(ROOT, "tmp", "reload-reports-broken-add-ext");

const STAMP = "2026-12-12T00:00:00-08:00 (1797062400)";

const HEADER = (name) =>
	[
		"/**",
		" *",
		" *\t@Project: @cldmv/slothlet",
		` *\t@Filename: tmp/reload-reports-broken-add-base/${name}`,
		` *\t@Date: ${STAMP}`,
		" *\t@Author: Nate Corcoran <CLDMV>",
		" *\t@Email: <Shinrai@users.noreply.github.com>",
		" *\t-----",
		" *\t@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)",
		` *\t@Last modified time: ${STAMP}`,
		" *\t-----",
		" *\t@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.",
		" *",
		" */",
		""
	].join("\n");

const GOOD = [
	HEADER("ext/x.mjs"),
	"/** The added module's file, broken by each row. */",
	'export function f() { return "added"; }',
	""
].join("\n");

const CHANGED = [HEADER("ext/x.mjs"), 'export function f() { return "changed"; }', ""].join("\n");

const GOOD_SUB = [HEADER("ext/sub/y.mjs"), 'export function g() { return "sub"; }', ""].join("\n");
const CHANGED_SUB = [HEADER("ext/sub/y.mjs"), 'export function g() { return "changed-sub"; }', ""].join("\n");

const GOOD_CJS = [HEADER("ext/xc.cjs"), 'module.exports.f = () => "cjs";', ""].join("\n");
const CHANGED_CJS = [HEADER("ext/xc.cjs"), 'module.exports.f = () => "changed-cjs";', ""].join("\n");
const BROKEN_CJS = [HEADER("ext/xc.cjs"), 'throw new Error("broken at top level");', 'module.exports.f = () => "cjs";', ""].join("\n");

/** Each way the subfolder file stops loading, with the coded error the reload must report. */
const SUB_BREAKS = [
	{
		name: "a top-level throw",
		code: "MODULE_IMPORT_FAILED",
		file: [HEADER("ext/sub/y.mjs"), 'throw new Error("broken at top level");', 'export function g() { return "sub"; }', ""].join("\n")
	},
	{
		name: "a syntax error",
		code: "MODULE_IMPORT_FAILED",
		file: [HEADER("ext/sub/y.mjs"), 'export function g( { return "sub"; }', ""].join("\n")
	},
	{
		name: "a callable then export",
		code: "MODULE_THENABLE_EXPORT",
		file: [HEADER("ext/sub/y.mjs"), 'export function g() { return "sub"; }', "export const then = (resolve) => resolve({ g });", ""].join(
			"\n"
		)
	}
];

/** Each way the file stops loading, with the coded error the reload must report. */
const BREAKS = [
	{
		name: "a top-level throw",
		code: "MODULE_IMPORT_FAILED",
		file: [HEADER("ext/x.mjs"), 'throw new Error("broken at top level");', 'export function f() { return "added"; }', ""].join("\n")
	},
	{
		name: "a syntax error",
		code: "MODULE_IMPORT_FAILED",
		file: [HEADER("ext/x.mjs"), 'export function f( { return "added"; }', ""].join("\n")
	},
	{
		name: "a callable then export",
		code: "MODULE_THENABLE_EXPORT",
		file: [HEADER("ext/x.mjs"), 'export function f() { return "added"; }', "export const then = (resolve) => resolve({ f });", ""].join(
			"\n"
		)
	}
];

beforeAll(() => {
	rmSync(BASE, { recursive: true, force: true });
	rmSync(EXT, { recursive: true, force: true });
	mkdirSync(EXT, { recursive: true });
	mkdirSync(path.join(EXT, "sub"), { recursive: true });
	mkdirSync(path.join(BASE, "data"), { recursive: true });
	writeFileSync(path.join(BASE, "data", "plain.mjs"), [HEADER("data/plain.mjs"), 'export default { tag: "plain" };', ""].join("\n"));
});

afterAll(() => {
	rmSync(BASE, { recursive: true, force: true });
	rmSync(EXT, { recursive: true, force: true });
});

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe.each(CONFIGS)(
	"an added module whose file no longer loads is reported by the reloads that re-read it — $mode/$runtime",
	({ mode, runtime }) => {
		/** The instance under test. @type {object|null} */
		let api = null;

		afterEach(async () => {
			await api?.slothlet?.shutdown();
			api = null;
		});

		const load = async () => {
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			writeFileSync(path.join(EXT, "x.mjs"), GOOD);
			writeFileSync(path.join(EXT, "xc.cjs"), GOOD_CJS);
			writeFileSync(path.join(EXT, "sub", "y.mjs"), GOOD_SUB);
			await api.data.plain;
			const moduleID = await api.slothlet.api.add("ext", EXT, { id: "ext-module" });
			expect(await api.ext.x.f(), "the module answers before the break").toBe("added");
			return { api, moduleID: Array.isArray(moduleID) ? moduleID[0] : moduleID };
		};

		it.each(BREAKS)(
			"a reload by the module's ID (api.slothlet.api.reload(moduleID)) reports $name with its coded error",
			async ({ file, code }) => {
				const { moduleID } = await load();
				writeFileSync(path.join(EXT, "x.mjs"), file);
				let thrown = null;
				try {
					await api.slothlet.api.reload(moduleID);
				} catch (error) {
					thrown = error;
				}
				// The reload by moduleID re-reads the file, so it reports the load failure with its coded error.
				expect(thrown?.code, `thrown=${thrown && thrown.message}`).toBe(code);
			}
		);

		it.each(BREAKS)(
			"a reload by the module's path (api.slothlet.api.reload('ext')) reports $name with its coded error",
			async ({ file, code }) => {
				await load();
				writeFileSync(path.join(EXT, "x.mjs"), file);
				let thrown = null;
				try {
					await api.slothlet.api.reload("ext");
				} catch (error) {
					thrown = error;
				}
				// The reload by path re-reads the file, so it reports the load failure with its coded error.
				expect(thrown?.code, `thrown=${thrown && thrown.message}`).toBe(code);
			}
		);

		it.each(BREAKS)(
			"an instance reload (api.slothlet.reload()) reports $name with the same coded error (#1336)",
			async ({ file, code }) => {
				const instance = (await load()).api;
				writeFileSync(path.join(EXT, "x.mjs"), file);
				let thrown = null;
				try {
					await instance.slothlet.reload();
				} catch (error) {
					thrown = error;
				}
				// The instance reload re-reads every module from disk, so it reports the load failure too.
				expect(thrown?.code, `thrown=${thrown && thrown.message}`).toBe(code);
			}
		);

		it.each(BREAKS)(
			"after an instance reload's reported failure the instance keeps its old copy and still answers ($name)",
			async ({ file, code }) => {
				const instance = (await load()).api;
				writeFileSync(path.join(EXT, "x.mjs"), file);
				let thrown = null;
				try {
					await instance.slothlet.reload();
				} catch (error) {
					thrown = error;
				}
				expect(thrown?.code, `thrown=${thrown && thrown.message}`).toBe(code);
				// A failed reload leaves the instance on the copy it had: the module still answers, and the rest of the
				// instance still works.
				expect(await instance.ext.x.f()).toBe("added");
				expect(instance.data.plain.tag).toBe("plain");
			}
		);

		it("after an edit, api.slothlet.api.reload() keeps the added folder's old answer and api.slothlet.api.reload('ext') reads the edit", async () => {
			await load();
			writeFileSync(path.join(EXT, "x.mjs"), CHANGED);
			await api.slothlet.api.reload();
			// The base reload does not read the added module's files again: the old answer stays.
			expect(await api.ext.x.f()).toBe("added");
			await api.slothlet.api.reload("ext");
			// The reload by path re-reads the file: the edit shows.
			expect(await api.ext.x.f()).toBe("changed");
		});

		it.each(SUB_BREAKS)(
			"a file broken in a subfolder is reported by the reload in eager mode and at the first access in lazy ($name)",
			async ({ file, code }) => {
				const { moduleID } = await load();
				writeFileSync(path.join(EXT, "sub", "y.mjs"), file);
				// Every reload that re-reads the module: by path, by moduleID, and the instance reload.
				const reloads = [
					["api.slothlet.api.reload('ext')", () => api.slothlet.api.reload("ext")],
					["api.slothlet.api.reload(moduleID)", () => api.slothlet.api.reload(moduleID)],
					["api.slothlet.reload()", () => api.slothlet.reload()]
				];
				for (const [name, run] of reloads) {
					let thrown = null;
					try {
						await run();
					} catch (error) {
						thrown = error;
					}
					if (mode === "eager") {
						// Eager re-imports the whole module, subfolder files included, so the reload rejects and keeps
						// the old copy.
						expect(thrown?.code, `${name}: thrown=${thrown && thrown.message}`).toBe(code);
					} else {
						// Lazy reads a subfolder file only when it is first needed, so the reload resolves.
						expect(thrown, `${name} resolves in lazy mode (thrown=${thrown && thrown.message})`).toBe(null);
					}
				}
				if (mode === "eager") {
					// The failed reloads keep the old copy: the subfolder file still answers.
					expect(await api.ext.sub.y.g()).toBe("sub");
				} else {
					// The failure reports at the first access into the file, with the old copy gone.
					let rejected = null;
					try {
						await api.ext.sub.y.g();
					} catch (error) {
						rejected = error;
					}
					expect(rejected?.code, `rejected=${rejected && rejected.message}`).toBe(code);
				}
			}
		);

		it("api.slothlet.reload({ instance: 'keep' }) keeps the loaded ES files' old answers and does not report one that no longer loads, and reads a CommonJS file again", async () => {
			const instance = (await load()).api;
			// The file is loaded before the edit: in lazy mode only loaded files keep their old answers.
			expect(await instance.ext.x.f()).toBe("added");
			writeFileSync(path.join(EXT, "x.mjs"), CHANGED);
			let thrown = null;
			try {
				await instance.slothlet.reload({ instance: "keep" });
			} catch (error) {
				thrown = error;
			}
			expect(thrown, `thrown=${thrown && thrown.message}`).toBe(null);
			// The keep-reload does not re-read what was already imported: the edit does not show.
			expect(await instance.ext.x.f()).toBe("added");
			// In lazy mode a file that was never loaded is read fresh at its first access; in eager mode every file
			// was loaded, so the old answer stays there too.
			writeFileSync(path.join(EXT, "sub", "y.mjs"), CHANGED_SUB);
			await instance.slothlet.reload({ instance: "keep" });
			expect(await instance.ext.sub.y.g()).toBe(mode === "lazy" ? "changed-sub" : "sub");
			// A file that no longer loads is not reported either: the reload resolves and the loaded copy answers on.
			writeFileSync(path.join(EXT, "x.mjs"), BREAKS[0].file);
			await instance.slothlet.reload({ instance: "keep" });
			expect(await instance.ext.x.f()).toBe("added");
			// A CommonJS file is read again by every keep-reload: the edit shows, and one that no longer loads is
			// reported while the old copy keeps answering.
			expect(await instance.ext.xc.f(), "the CommonJS file answers before the edit").toBe("cjs");
			writeFileSync(path.join(EXT, "xc.cjs"), CHANGED_CJS);
			await instance.slothlet.reload({ instance: "keep" });
			expect(await instance.ext.xc.f()).toBe("changed-cjs");
			writeFileSync(path.join(EXT, "xc.cjs"), BROKEN_CJS);
			let cjsThrown = null;
			try {
				await instance.slothlet.reload({ instance: "keep" });
			} catch (error) {
				cjsThrown = error;
			}
			expect(cjsThrown?.code, `cjsThrown=${cjsThrown && cjsThrown.message}`).toBe("MODULE_IMPORT_FAILED");
			expect(await instance.ext.xc.f()).toBe("changed-cjs");
		});
	}
);
