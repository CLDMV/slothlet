/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/modules/module-then-export-refusal.test.vitest.mjs
 *	@Date: 2026-12-11T00:55:43-08:00 (1796979343)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T01:49:31-08:00 (1796982571)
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
 * @module tests/vitests/suites/modules/module-then-export-refusal
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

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
});
