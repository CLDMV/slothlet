/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/ownership/ownership-after-removal.test.vitest.mjs
 *	@Date: 2026-12-27T00:00:00-08:00 (1798358400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T00:00:00-08:00 (1798358400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a path holds after a removal (#2139): the remaining module's value with every member in the form it
 * had, or nothing where no remaining module holds anything, by id and by path, and the same after a full reload.
 * @module tests/vitests/suites/ownership/ownership-after-removal
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeEach, afterEach, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { suppressSlothletDebugOutput } from "../../setup/vitest-helper.mjs";

const ROOT = path.join(process.cwd(), "tmp", "2139-after-removal");
let seq = 0;

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/** Read a dotted path, loading each step. */
const hop = async (api, dotted) => {
	let value = api;
	for (const key of dotted.split(".")) value = await value?.[key];
	return value;
};

/** Each form `slot` can have, its export and what a read of it answers. */
const FORMS = [
	["a plain object", '{ k: "a" }', async (slot) => [typeof slot, await slot.k], ["object", "a"]],
	["a class instance", 'new (class Held { k = "a"; })()', async (slot) => [typeof slot, await slot.k], ["object", "a"]],
	["an array", '["a", "c"]', async (slot) => [Array.isArray(slot), await slot[0], slot.length], [true, "a", 2]],
	["a nested object", '{ o: { k: "a" } }', async (slot) => [typeof slot, await (await slot.o).k], ["object", "a"]],
	["an object with a method", '{ f() { return "f"; } }', async (slot) => [typeof slot, await slot.f()], ["object", "f"]],
	["an object with a getter", '{ get g() { return "g"; } }', async (slot) => [typeof slot, await slot.g], ["object", "g"]],
	["an object holding null", "{ n: null }", async (slot) => [typeof slot, await slot.n], ["object", null]]
];

/** How the replacing module is removed. */
const ROUTES = [
	["by id", (api, id) => api.slothlet.api.remove(id)],
	["by path", (api, _, at) => api.slothlet.api.remove(at)]
];

describe.each([["eager"], ["lazy"]])("what a path holds after a removal (%s)", (mode) => {
	let api;
	let dir;
	let restoreDebugOutput;

	beforeEach(() => {
		restoreDebugOutput = suppressSlothletDebugOutput();
		dir = path.join(ROOT, `${mode}-${seq++}`);
	});
	afterEach(async () => {
		await api?.shutdown();
		api = null;
		restoreDebugOutput();
	});

	const write = (file, body) => {
		mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
		writeFileSync(path.join(dir, file), body);
	};
	const boot = async () => {
		write("base/core/alpha.mjs", 'export const alpha = () => "base";\n');
		return slothlet({ base: path.join(dir, "base"), mode, silent: true, api: { collision: { override: true } } });
	};
	const add = (at, folder, id, how) =>
		api.slothlet.api.add(at, path.join(dir, folder), { id, ...(how ? { collision: { mode: how } } : {}) });
	const replace = (at, folder, id) => add(at, folder, id, "replace");
	const SLOT = "h.t.table.slot";

	/** `a` with `slot`, then `b` over it with `replace`. */
	const layered = async (slot, fn = 'export default () => "b";\n', fixed = false) => {
		write(
			"a/t.mjs",
			fixed
				? `export const table = {};\nObject.defineProperty(table, "slot", { value: ${slot}, enumerable: true });\n`
				: `export const table = { slot: ${slot} };\n`
		);
		write("b/slot.mjs", fn);
		api = await boot();
		await add("h", "a", "a");
		await replace(SLOT, "b", "b");
	};

	describe.each(ROUTES)("removing the replacing module %s", (_route, remove) => {
		it.each(FORMS)("gives back %s with every member, and after a full reload", async (_form, source, view, expected) => {
			await layered(source);
			expect(await (await hop(api, SLOT))()).toBe("b");

			await remove(api, "b", SLOT);
			expect(await view(await hop(api, SLOT))).toEqual(expected);

			await api.slothlet.reload();
			expect(await view(await hop(api, SLOT))).toEqual(expected);
		});

		it.each(FORMS)("gives back %s where the module's own member is not configurable", async (_form, source, view, expected) => {
			await layered(source, undefined, true);
			await remove(api, "b", SLOT);
			expect(await view(await hop(api, SLOT))).toEqual(expected);
		});

		it("takes the replacing function's own member with it", async () => {
			await layered('{ k: "a" }', 'export default Object.assign(() => "b", { own: 1 });\n');
			await remove(api, "b", SLOT);
			const slot = await hop(api, SLOT);
			expect([typeof slot, await slot.k, slot.own]).toEqual(["object", "a", undefined]);
		});

		it("answers the same to a module reading through self", async () => {
			write(
				"r/read.mjs",
				`import { self } from "@cldmv/slothlet/runtime";\nexport const read = async () => { const slot = await self.h.t.table.slot; return [typeof slot, await slot.k]; };\n`
			);
			await layered('{ k: "a" }');
			await add("r", "r", "r");
			await remove(api, "b", SLOT);
			expect(await (await api.r).read()).toEqual(["object", "a"]);
		});
	});

	it("leaves the replacing function when the module below it is removed first, then nothing", async () => {
		await layered('{ k: "a" }');
		await api.slothlet.api.remove("a");
		expect(await (await hop(api, SLOT))()).toBe("b");

		await api.slothlet.api.remove("b");
		expect(await hop(api, SLOT)).toBeUndefined();
	});

	/** `ha/x.mjs` becomes `h` itself, so only `o` puts anything at `h.x`. */
	const claimed = async (value) => {
		write("ha/x.mjs", 'export default () => "a-fn";\n');
		write("ho/x.mjs", `export default ${value};\n`);
		api = await boot();
		await add("h", "ha", "a");
		await api.slothlet.api.add("h.x", path.join(dir, "ho", "x.mjs"), { id: "o", collision: { mode: "replace" } });
	};
	const nothingAtX = async () => {
		const h = await api.h;
		expect([await h.x, Object.keys(h).includes("x"), await h()]).toEqual([undefined, false, "a-fn"]);
	};

	describe.each(ROUTES)("removing the only module that put anything at a path, %s", (_route, remove) => {
		it.each([
			["an object", "{ v: 1 }"],
			["a function", '() => "o"'],
			["an array", "[1, 2]"]
		])("leaves nothing there where it put %s, and after a full reload", async (_form, value) => {
			await claimed(value);
			await remove(api, "o", "h.x");
			await nothingAtX();

			await api.slothlet.reload();
			await nothingAtX();
		});

		it("leaves nothing there the second time either", async () => {
			await claimed("{ v: 1 }");
			await remove(api, "o", "h.x");
			await api.slothlet.api.add("h.x", path.join(dir, "ho", "x.mjs"), { id: "o", collision: { mode: "replace" } });
			expect(await (await hop(api, "h.x")).v).toBe(1);

			await remove(api, "o", "h.x");
			await nothingAtX();
		});
	});

	it("keeps a module mounted below a path when the one that put the value there is removed", async () => {
		write("d/leaf.mjs", 'export const leaf = () => "d";\n');
		await claimed("{ v: 1 }");
		await add("h.x.sub", "d", "d");
		await api.slothlet.api.remove("o");
		const x = await hop(api, "h.x");
		expect([Object.keys(x), await (await x.sub).leaf()]).toEqual([["sub"], "d"]);

		await api.slothlet.api.remove("d");
		await nothingAtX();
	});

	it("gives back an object a module created at runtime when the module over it is removed", async () => {
		write("ha/x.mjs", 'export default () => "a-fn";\n');
		write("ha/make.mjs", `import { self } from "@cldmv/slothlet/runtime";\nexport const make = () => { self.h.y = { r: 1 }; };\n`);
		write("ho/y.mjs", 'export default () => "o";\n');
		api = await boot();
		await add("h", "ha", "a");
		await (await api.h).make();
		await api.slothlet.api.add("h.y", path.join(dir, "ho", "y.mjs"), { id: "o", collision: { mode: "replace" } });
		await api.slothlet.api.remove("o");
		const y = await hop(api, "h.y");
		expect([typeof y, y?.r]).toEqual(["object", 1]);
	});

	it("keeps a member code deleted before the replace gone after the removal", async () => {
		write("a/t.mjs", 'export const table = { slot: { k: "a", j: "j" } };\n');
		write("b/slot.mjs", 'export default () => "b";\n');
		api = await boot();
		await add("h", "a", "a");
		delete (await hop(api, SLOT)).k;
		await replace(SLOT, "b", "b");
		await api.slothlet.api.remove("b");
		const slot = await hop(api, SLOT);
		expect([await slot.k, await slot.j]).toEqual([undefined, "j"]);
	});

	it.each([
		["a new member", "w", "w"],
		["a value over a member", "k", "z"]
	])("keeps %s code wrote before the replace after the removal", async (_form, key, value) => {
		write("a/t.mjs", 'export const table = { slot: { k: "a" } };\n');
		write("b/slot.mjs", 'export default () => "b";\n');
		api = await boot();
		await add("h", "a", "a");
		(await hop(api, SLOT))[key] = value;
		await replace(SLOT, "b", "b");
		await api.slothlet.api.remove("b");
		const slot = await hop(api, SLOT);
		expect([typeof slot, await slot[key]]).toEqual(["object", value]);
	});

	it("keeps what code wrote and deleted on a folder a function replaced", async () => {
		write("a/t/slot/x.mjs", 'export const k = "a";\n');
		write("a/t/slot/y.mjs", 'export const y = () => "y";\n');
		write("b/slot.mjs", 'export default () => "b";\n');
		api = await boot();
		await add("h", "a", "a");
		const folder = await hop(api, "h.t.slot");
		folder.w = "w";
		delete folder.y;
		await replace("h.t.slot", "b", "b");
		await api.slothlet.api.remove("b");
		const slot = await hop(api, "h.t.slot");
		expect([typeof slot, Object.keys(slot).sort(), await slot.w, await slot.y]).toEqual(["object", ["w", "x"], "w", undefined]);
	});

	it.each([
		["c", "b"],
		["b", "c"]
	])("keeps a deleted member off the modules stacked over it, removing %s then %s", async (first, second) => {
		write("a/t.mjs", 'export const table = { slot: { k: "a", j: "j" } };\n');
		write("b/slot.mjs", 'export default () => "b";\n');
		write("c/slot.mjs", 'export default () => "c";\n');
		api = await boot();
		await add("h", "a", "a");
		delete (await hop(api, SLOT)).k;
		await replace(SLOT, "b", "b");
		await replace(SLOT, "c", "c");

		await api.slothlet.api.remove(first);
		const standing = await hop(api, SLOT);
		expect([typeof standing, await standing.k]).toEqual(["function", undefined]);

		await api.slothlet.api.remove(second);
		const slot = await hop(api, SLOT);
		expect([typeof slot, await slot.k, await slot.j]).toEqual(["object", undefined, "j"]);
	});

	describe.each([
		["a getter", "get g() { return 'g'; }"],
		["a setter only", "set g(value) {}"],
		["a getter and setter", "get g() { return 'g'; }, set g(value) {}"]
	])("%s deleted from a mount two modules share", (_form, accessor) => {
		it.each([
			["the shared path", "h.box"],
			["the added module's id", "B"],
			["the base", "."]
		])("stays gone through three reloads of %s", async (_label, target) => {
			write("base/h/box.mjs", `export default { v: 1, ${accessor} };\n`);
			write("B/box.mjs", "export default { b: 2 };\n");
			api = await boot();
			await add("h", "B", "B");
			await api.h.box;
			delete api.h.box.g;
			for (let count = 0; count < 3; count++) {
				await api.slothlet.api.reload(target);
				await api.h.box;
				expect(Object.keys(api.h.box).sort()).toEqual(["b", "v"]);
			}
		});
	});

	it("keeps the getter code defined over the file's one through two reloads", async () => {
		write("base/h/box.mjs", 'export default { get g() { return "file"; } };\n');
		write("B/box.mjs", "export default { b: 2 };\n");
		api = await boot();
		await add("h", "B", "B");
		await api.h.box;
		Object.defineProperty(api.h.box, "g", { get: () => "code", enumerable: true, configurable: true });
		for (let count = 0; count < 2; count++) {
			await api.slothlet.api.reload("h.box");
			await api.h.box;
			expect(api.h.box.g).toBe("code");
		}
	});

	it("leaves the function when the path it shares with a merge-replace namespace is removed", async () => {
		write("pb/x.mjs", 'export const x = () => "b-x";\n');
		write("pa/extra.mjs", 'export const extra = () => "a-extra";\n');
		api = await boot();
		await add("plugins", "pb", "b");
		await add("plugins.x", "pa", "a", "merge-replace");
		await api.slothlet.api.remove("plugins.x");
		const x = await hop(api, "plugins.x");
		expect([await x(), Object.keys(x)]).toEqual(["b-x", []]);
	});
});
