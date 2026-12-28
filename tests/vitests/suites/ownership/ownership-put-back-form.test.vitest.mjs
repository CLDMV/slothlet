/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/ownership/ownership-put-back-form.test.vitest.mjs
 *	@Date: 2026-12-28T07:49:12-08:00 (1798472952)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T12:25:54-08:00 (1798489554)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The form a member comes back in when the module over it leaves (#2139): a put-back keeps the base
 * member's own form — an array, a class instance, a primitive, null — instead of setting new content on a shell whose
 * form was fixed when it was created, and a runtime write survives that change of form when its module does.
 * @module tests/vitests/suites/ownership/ownership-put-back-form
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeEach, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { suppressSlothletDebugOutput } from "../../setup/vitest-helper.mjs";

const ROOT = path.join(process.cwd(), "tmp", "2139-put-back-form");
let seq = 0;

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

// The modules of every row are adds at `h`, as the design's a, b, c are: the instance's base stays out of it.
describe.each([["eager"], ["lazy"]])("the form a put-back keeps (#2139, %s)", (mode) => {
	let api;
	let dir;
	let restoreDebugOutput;

	const write = (name, files) => {
		for (const [file, body] of Object.entries(files)) {
			const target = path.join(dir, name, file);
			mkdirSync(path.dirname(target), { recursive: true });
			writeFileSync(target, body);
		}
	};
	const add = (apiPath, name, options = {}) => api.slothlet.api.add(apiPath, path.join(dir, name), { id: name, ...options });
	// Reads one member at a time, so a lazy folder on the way is loaded as a caller's read loads it.
	const read = async (apiPath) => {
		let value = api;
		for (const key of apiPath.split(".")) value = await value?.[key];
		return value;
	};
	const ownerOf = (apiPath) => resolveWrapper(api.core).____slothlet.handlers.ownership.getCurrentOwner(apiPath)?.moduleID ?? null;

	beforeEach(async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		dir = path.join(ROOT, `${mode}-${++seq}`);
		mkdirSync(path.join(dir, "base", "core"), { recursive: true });
		writeFileSync(path.join(dir, "base", "core", "alpha.mjs"), 'export const alpha = () => "base";\n');
		api = await slothlet({ base: path.join(dir, "base"), mode, runtime: "async", silent: true, api: { collision: { override: true } } });
	});

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		restoreDebugOutput?.();
	});

	// Row 1. a holds an array, a class instance and null at h; x takes them over with replace; remove(x) puts each
	// back in its own form, not as content set on the shell that happens to stand there.
	it.each([["path"], ["id"]])("remove(x) by %s puts a's array, class instance and null back in their own forms", async (way) => {
		write("a", {
			"d1.mjs": 'export class Foo {}\nexport const arr = ["b", 1];\nexport const inst = new Foo();\nexport const nil = null;\n'
		});
		write("x", {
			"d1.mjs": 'export const arr = { replaced: true };\nexport const inst = { replaced: true };\nexport const nil = "replaced";\n'
		});
		await add("h", "a");
		await add("h", "x", { collision: { mode: "replace" } });
		expect(Array.isArray(await read("h.d1.arr"))).toBe(false);

		if (way === "path") await api.slothlet.api.remove("h");
		else await api.slothlet.api.remove("x");

		expect(Array.isArray(await read("h.d1.arr"))).toBe(true);
		expect([...(await read("h.d1.arr"))]).toEqual(["b", 1]);
		expect(await read("h.d1.inst")).toBeInstanceOf(await read("h.d1.Foo"));
		expect(await read("h.d1.nil")).toBe(null);
	});

	// Row 2. A reference taken before x's add is the same array again after the removal: the same object, with what
	// a put in it.
	it.each([["path"], ["id"]])("remove(x) by %s gives a held array reference the same object back with its entries", async (way) => {
		write("a", { "d1.mjs": 'export const arr = ["b", 1];\n' });
		write("x", { "d1.mjs": "export const arr = { replaced: true };\n" });
		await add("h", "a");
		const held = await read("h.d1.arr");
		expect(Array.isArray(held)).toBe(true);
		await add("h", "x", { collision: { mode: "replace" } });
		// The reference taken before the add is untouched: it still answers a's entries (design row 2). The add's
		// effect is on the slot, which now answers x's object.
		expect(held).toEqual(["b", 1]);
		expect(await read("h.d1.arr")).toEqual({ replaced: true });

		if (way === "path") await api.slothlet.api.remove("h");
		else await api.slothlet.api.remove("x");

		const after = await read("h.d1.arr");
		expect(after).toBe(held);
		expect(Array.isArray(after)).toBe(true);
		expect([...after]).toEqual(["b", 1]);
	});

	// Row 3. a's array is at h.t.k, x replaces it, and d is mounted below it at h.t.k.sub. remove(x) puts the array
	// back and d's mount stands under it.
	it.each([["path"], ["id"]])("remove(x) by %s puts a's array back with the mount below it still standing", async (way) => {
		write("a", { "t.mjs": 'export const k = ["b", 1];\n' });
		write("x", { "t.mjs": "export const k = { replaced: true };\n" });
		write("d", { "m.mjs": 'export const m = () => "d-m";\n' });
		await add("h", "a");
		await add("h", "x", { collision: { mode: "replace" } });
		await add("h.t.k.sub", "d");
		expect(Array.isArray(await read("h.t.k"))).toBe(false);

		if (way === "path") await api.slothlet.api.remove("h");
		else await api.slothlet.api.remove("x");

		const k = await read("h.t.k");
		expect(Array.isArray(k)).toBe(true);
		expect([...k]).toEqual(["b", 1]);
		expect(await (await read("h.t.k.sub")).m()).toBe("d-m");
		expect(ownerOf("h.t.k.sub")).toBe("d");
	});

	// Row 4. As row 3 with a's value null: removing x leaves d's mount standing on the container, and removing d
	// then leaves the null a holds.
	it.each([["path"], ["id"]])(
		"with a null base value, remove(x) by %s keeps the mount and removing it gives the null back",
		async (way) => {
			write("a", { "t.mjs": "export const k = null;\n" });
			write("x", { "t.mjs": "export const k = { replaced: true };\n" });
			write("d", { "m.mjs": 'export const m = () => "d-m";\n' });
			await add("h", "a");
			await add("h", "x", { collision: { mode: "replace" } });
			await add("h.t.k.sub", "d");

			if (way === "path") await api.slothlet.api.remove("h");
			else await api.slothlet.api.remove("x");

			expect(await (await read("h.t.k.sub")).m()).toBe("d-m");
			expect(ownerOf("h.t.k.sub")).toBe("d");

			await api.slothlet.api.remove("d");
			expect(await read("h.t.k")).toBe(null);
		}
	);

	// Row 6. A write the host made at runtime on a node whose export changes form on a reload stays, when the module
	// that owns the member stays: the new form carries the write over.
	it("a runtime write survives a reload that changes the member's form when its module stays", async () => {
		write("a", { "a.mjs": 'export const a = ["b", 1];\n' });
		await add("h", "a");
		const node = await read("h.a");
		node.written = "W";
		expect(await read("h.a.written")).toBe("W");
		write("a", { "a.mjs": 'export const a = { from: "object" };\n' });
		await api.slothlet.api.reload("a");
		const after = await read("h.a");
		expect(Array.isArray(after)).toBe(false);
		expect(await read("h.a.written")).toBe("W");
	});

	// Row 7. x's object is replaced by a's primitive when x is removed. A reference held to x's object answers no
	// code of x's any more: the member it named is gone with the form. With no rule set nothing runs for x.
	it.each([["path"], ["id"]])("remove(x) by %s leaves a held reference to its object answering none of x's code", async (way) => {
		write("a", { "o.mjs": "export const o = 7;\n" });
		write("x", { "o.mjs": 'export const o = { f: () => "x-code" };\n' });
		await add("h", "a");
		await add("h", "x", { collision: { mode: "replace" } });
		const held = await read("h.o");
		expect(await held.f()).toBe("x-code");

		if (way === "path") await api.slothlet.api.remove("h");
		else await api.slothlet.api.remove("x");

		expect(held.f).toBeUndefined();
	});
});

// Row 5. A default export that is a class instance keeps the node a reload fills: the reference taken before the
// reload is the same instance the api answers after it (eager mode, as the design's row names).
describe("the form a put-back keeps (#2139, a reload keeps the instance)", () => {
	let api;
	let dir;
	let restoreDebugOutput;

	const write = (name, files) => {
		for (const [file, body] of Object.entries(files)) {
			const target = path.join(dir, name, file);
			mkdirSync(path.dirname(target), { recursive: true });
			writeFileSync(target, body);
		}
	};

	beforeEach(async () => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		dir = path.join(ROOT, `eager-${++seq}`);
		mkdirSync(path.join(dir, "base", "core"), { recursive: true });
		writeFileSync(path.join(dir, "base", "core", "alpha.mjs"), 'export const alpha = () => "base";\n');
		api = await slothlet({
			base: path.join(dir, "base"),
			mode: "eager",
			runtime: "async",
			silent: true,
			api: { collision: { override: true } }
		});
	});

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		api = null;
		restoreDebugOutput?.();
	});

	it("a reload of a default-export class instance keeps the held reference the same instance", async () => {
		write("a", { "inst.mjs": 'class Foo { made() { return "a-made"; } }\nexport default new Foo();\n' });
		await api.slothlet.api.add("h", path.join(dir, "a"), { id: "a" });
		const held = await read("h.inst");
		expect(held.made()).toBe("a-made");
		await api.slothlet.api.reload("a");
		expect(await read("h.inst")).toBe(held);
	});

	// Reads one member at a time, so a lazy folder on the way is loaded as a caller's read loads it.
	async function read(apiPath) {
		let value = api;
		for (const key of apiPath.split(".")) value = await value?.[key];
		return value;
	}
});
