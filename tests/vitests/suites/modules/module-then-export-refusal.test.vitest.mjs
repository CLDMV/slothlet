/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/modules/module-then-export-refusal.test.vitest.mjs
 *	@Date: 2026-12-11T00:55:43-08:00 (1796979343)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T18:00:43-08:00 (1797040843)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module whose own `then` export is callable is refused with `MODULE_THENABLE_EXPORT`, in eager
 * mode at load and in lazy mode when the node is awaited (#1301). JavaScript resolves the import of such a module
 * through its own `then` — the engine calls it while resolving the import promise, before slothlet sees any
 * exports — so what the loader receives is whatever the `then` hands back, and the refusal reads the resolved
 * record: the record an import resolves with is a module namespace whatever the file is, so anything else is the
 * module's `then` speaking. A `then` that holds data is an ordinary export and loads, as the module structure docs
 * pin.
 *
 * @description
 * The eager rows boot an instance over a fixture whose module exports a callable `then` and assert the boot
 * rejects with the documented code, its message naming the file; what plain JavaScript gives without the refusal
 * is a bare `TypeError` reading exports off a value that is no object (a `then` that resolved with a primitive),
 * or a load that silently succeeds with the module's `then`'s own value as the exports. The lazy rows await the
 * node and assert the same refusal. The data row pins the boundary: a `then` holding data loads and reads back.
 * The remaining rows take the other routes a file is loaded by: an `api.slothlet.api.add` of the folder or of the
 * file, a reload (by moduleID, and a full reload of the base) after the file on disk gained a callable `then`, and
 * the browser loader (a `loader.files` list) in eager and lazy mode.
 * @module tests/vitests/suites/modules/module-then-export-refusal
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { generateManifest } from "#helpers/generate-manifest";

const ROOT = path.join(process.cwd(), "tmp", "module-then-export-refusal");
const BASE = path.join(ROOT, "api");

beforeAllWrite();

/**
 * Write the fixture: three modules under `thenres`, `thenobj` and `thendata`.
 * @returns {void}
 */
function beforeAllWrite() {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "thenres"), { recursive: true });
	mkdirSync(path.join(BASE, "thenobj"), { recursive: true });
	mkdirSync(path.join(BASE, "thendata"), { recursive: true });
	// A `then` that resolves the import with a primitive: the resolution hands the loader a value no
	// `in` probe can read, which used to surface as a bare TypeError.
	writeFileSync(
		path.join(BASE, "thenres", "m.mjs"),
		["export function then(resolve) {", "\tresolve(42);", "}", "export const k = 1;"].join("\n")
	);
	// A `then` that resolves the import with an object: the resolution hands the loader that object
	// as the module record, which used to load silently as the module's exports.
	writeFileSync(
		path.join(BASE, "thenobj", "m.mjs"),
		["export function then(resolve) {", "\tresolve({ hijacked: true });", "}", "export const k = 1;"].join("\n")
	);
	// A `then` holding data: an ordinary export, never a thenable.
	writeFileSync(path.join(BASE, "thendata", "m.mjs"), ["export const then = 1;", "export const k = 2;"].join("\n"));
}

/** The source of a file whose `then` resolves the import with a primitive. */
const THEN_SOURCE = ["export function then(resolve) {", "\tresolve(42);", "}", "export const k = 1;"].join("\n");

/**
 * The error a call rejects with, or `undefined` when it settles.
 * @param {() => Promise<unknown>} run - The call.
 * @returns {Promise<any>} The error, if any.
 */
async function rejection(run) {
	try {
		await run();
	} catch (caught) {
		return caught;
	}
	return undefined;
}

/**
 * Write a fresh folder for one reload row: a base holding `b.mjs` and a mount folder holding `p.mjs`.
 * @param {string} name - The row's folder name.
 * @returns {{ base: string, plug: string, baseFile: string, plugFile: string }} The paths.
 */
function reloadFixture(name) {
	const dir = path.join(ROOT, "reload", name);
	rmSync(dir, { recursive: true, force: true });
	mkdirSync(path.join(dir, "base"), { recursive: true });
	mkdirSync(path.join(dir, "plug"), { recursive: true });
	const baseFile = path.join(dir, "base", "b.mjs");
	const plugFile = path.join(dir, "plug", "p.mjs");
	writeFileSync(baseFile, "export const k = 1;\n");
	writeFileSync(plugFile, "export const k = 1;\n");
	return { base: path.join(dir, "base"), plug: path.join(dir, "plug"), baseFile, plugFile };
}

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

describe.each(["async", "live"])("a module exporting a callable then is refused > $runtime", (runtime) => {
	it("eager mode refuses the load with MODULE_THENABLE_EXPORT when the then resolves with a primitive", async () => {
		let error;
		try {
			await slothlet({ base: path.join(BASE, "thenres"), mode: "eager", runtime, silent: true });
		} catch (caught) {
			error = caught;
		}
		expect(error?.code).toBe("MODULE_THENABLE_EXPORT");
		expect(String(error?.message)).toContain("thenres");
		expect(String(error?.message)).toContain("then");
	});

	it("eager mode refuses the load with MODULE_THENABLE_EXPORT when the then resolves with an object", async () => {
		let error;
		try {
			await slothlet({ base: path.join(BASE, "thenobj"), mode: "eager", runtime, silent: true });
		} catch (caught) {
			error = caught;
		}
		expect(error?.code).toBe("MODULE_THENABLE_EXPORT");
		expect(String(error?.message)).toContain("thenobj");
	});

	it("lazy mode refuses the awaited node with MODULE_THENABLE_EXPORT", async () => {
		const api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
		try {
			let error;
			try {
				await api.thenres;
			} catch (caught) {
				error = caught;
			}
			expect(error?.code).toBe("MODULE_THENABLE_EXPORT");
			expect(String(error?.message)).toContain("thenres");
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("lazy mode refuses the awaited node when the then resolves with an object", async () => {
		const api = await slothlet({ base: BASE, mode: "lazy", runtime, silent: true });
		try {
			let error;
			try {
				await api.thenobj;
			} catch (caught) {
				error = caught;
			}
			expect(error?.code).toBe("MODULE_THENABLE_EXPORT");
			expect(String(error?.message)).toContain("thenobj");
		} finally {
			await api.slothlet.shutdown();
		}
	});

	it("a then holding data is an ordinary export and reads back", async () => {
		const api = await slothlet({ base: path.join(BASE, "thendata"), mode: "lazy", runtime, silent: true });
		try {
			// The load first: an unloaded node answers `then` itself (the wrapper's own then-arm),
			// so the member reads only once the node has loaded.
			const loaded = await api.m;
			expect(loaded.then).toBe(1);
			expect(loaded.k).toBe(2);
		} finally {
			await api.slothlet.shutdown();
		}
	});
	describe.each(["eager", "lazy"])("other load routes > %s", (mode) => {
		it("an api.add of the folder refuses the module with MODULE_THENABLE_EXPORT", async () => {
			const api = await slothlet({ base: path.join(BASE, "thendata"), mode, runtime, silent: true });
			try {
				const error = await rejection(async () => {
					await api.slothlet.api.add("added", path.join(BASE, "thenres"));
					await api.added.m;
				});
				expect(error?.code).toBe("MODULE_THENABLE_EXPORT");
				expect(String(error?.message)).toContain("thenres");
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it("an api.add of the file refuses it with MODULE_THENABLE_EXPORT", async () => {
			const api = await slothlet({ base: path.join(BASE, "thendata"), mode, runtime, silent: true });
			try {
				const error = await rejection(async () => {
					await api.slothlet.api.add("added", path.join(BASE, "thenobj", "m.mjs"));
					await api.added;
				});
				expect(error?.code).toBe("MODULE_THENABLE_EXPORT");
				expect(String(error?.message)).toContain("thenobj");
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it("a reload by moduleID refuses a mounted file that gained a callable then", async () => {
			const fixture = reloadFixture(`id-${runtime}-${mode}`);
			const api = await slothlet({ base: fixture.base, mode, runtime, silent: true });
			try {
				await api.slothlet.api.add("plug", fixture.plug, { id: "plug-id" });
				expect(await api.plug.p.k).toBe(1);
				writeFileSync(fixture.plugFile, THEN_SOURCE);
				const error = await rejection(async () => {
					await api.slothlet.api.reload("plug-id");
					await api.plug.p;
				});
				expect(error?.code).toBe("MODULE_THENABLE_EXPORT");
				expect(String(error?.message)).toContain("p.mjs");
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it("a full reload refuses a base file that gained a callable then", async () => {
			const fixture = reloadFixture(`full-${runtime}-${mode}`);
			const api = await slothlet({ base: fixture.base, mode, runtime, silent: true });
			try {
				expect(await api.b.k).toBe(1);
				writeFileSync(fixture.baseFile, THEN_SOURCE);
				const error = await rejection(async () => {
					await api.slothlet.api.reload();
					await api.b;
				});
				expect(error?.code).toBe("MODULE_THENABLE_EXPORT");
				expect(String(error?.message)).toContain("b.mjs");
			} finally {
				await api.slothlet.shutdown();
			}
		});

		it("the browser loader refuses the module with MODULE_THENABLE_EXPORT", async () => {
			const base = path.join(BASE, "thenres");
			const manifest = await generateManifest(base);
			let api;
			const error = await rejection(async () => {
				api = await slothlet({ base, mode, runtime, silent: true, loader: { files: manifest } });
				await api.m;
			});
			if (api) await api.slothlet.shutdown();
			expect(error?.code).toBe("MODULE_THENABLE_EXPORT");
			// A browser file is named by its path in the file list, relative to the base.
			expect(String(error?.message)).toContain("m.mjs");
		});
	});
});
