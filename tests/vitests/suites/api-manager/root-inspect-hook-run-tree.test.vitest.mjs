/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/root-inspect-hook-run-tree.test.vitest.mjs
 *	@Date: 2026-12-12T00:00:00-08:00 (1797062400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T00:00:00-08:00 (1797062400)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A hook a run with a tree of its own writes stays in the run and reads back inside it, and a hook that
 * is not a function is an ordinary member (#1380 review).
 *
 * @description
 * Once a run has a tree of its own, a hook written or defined on its root view lands on the instance and survives
 * it, where every other name the run writes stays in it, and a delete in the run takes a hook the host wrote off the
 * instance's print. The rows write and define the hook in such a run — through the view and through a module's
 * `self` — and delete a hook the host wrote, each compared with the api's print outside the run. A value written or
 * defined for the hook that is not a function is an ordinary symbol member, as on a plain object: the print keeps
 * the members and lists the symbol with its value, and deleting it gives the print back as it was.
 *
 * Whoever runs inside the run reads what the run wrote back: a member the run writes, defines or deletes on the root
 * — a hook among them — answers through the run's view and through a module's `self` (the read, `in`, the
 * descriptor and the hook's own answer to `util.inspect`), and the instance sees none of it. A member the host wrote
 * is taken off the run's reads by a delete in the run and stays the instance's.
 *
 * @module tests/vitests/suites/api-manager/root-inspect-hook-run-tree
 */
import util from "node:util";
import path from "node:path";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { describe, it, expect, afterEach, beforeEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

/**
 * A fresh instance base: a member file, a module that writes the hook on its `self`, and a folder for the run's own
 * module.
 * @param {string} dir - The base directory to write.
 * @returns {Promise<string>} The base path.
 */
async function writeBase(dir) {
	await mkdir(path.join(dir, "ns"), { recursive: true });
	await mkdir(path.join(dir, "x"), { recursive: true });
	await writeFile(path.join(dir, "ns", "one.mjs"), "export const one = 1;\n", "utf8");
	await writeFile(path.join(dir, "x", "item.mjs"), "export const item = 2;\n", "utf8");
	await writeFile(
		path.join(dir, "writer.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			'import util from "node:util";',
			"",
			"export function writeHookOnSelf() {",
			'\tself[util.inspect.custom] = () => "Z";',
			'\treturn "ran";',
			"}",
			"",
			"export function readFoo() {",
			"\treturn self.foo;",
			"}",
			"export function writeFooOnSelf() {",
			"\tself.foo = 11;",
			"\treturn self.foo;",
			"}",
			"export function readBar() {",
			"\treturn self.bar;",
			"}",
			"export function readEarly() {",
			"\treturn self.early;",
			"}",
			"export function readHost() {",
			"\treturn self.host;",
			"}",
			"export function hasFoo() {",
			'\treturn "foo" in self;',
			"}",
			"export function describeFoo() {",
			'\treturn Reflect.getOwnPropertyDescriptor(self, "foo");',
			"}",
			"export function callHook() {",
			"\tconst hook = self[util.inspect.custom];",
			'\treturn typeof hook === "function" ? hook.call(self) : "none";',
			"}",
			""
		].join("\n"),
		"utf8"
	);
	return dir;
}

describe.each(getMatrixConfigs({}))("a hook a run with a tree of its own writes stays in the run > $name", ({ mode, runtime }) => {
	/** @type {string|undefined} The instance base this test wrote. */
	let base;
	/** @type {object|undefined} The instance. */
	let api;

	beforeEach(async () => {
		base = await writeBase(path.join("tmp", "root-inspect-hook-run-tree", `${mode}-${runtime}-${process.pid}-${Date.now()}`));
		api = await slothlet({ base, mode, runtime, silent: true });
	});

	afterEach(async () => {
		await api?.shutdown?.();
		api = undefined;
		if (base !== undefined) await rm(base, { recursive: true, force: true });
		base = undefined;
	});

	it("a hook written through the run's view after the run has its own tree stays in the run", async () => {
		const before = util.inspect(api);
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("added", path.join(base, "x"));
			view[util.inspect.custom] = () => "M";
		});
		expect(util.inspect(api)).toBe(before);
		expect(Reflect.ownKeys(api).includes(util.inspect.custom)).toBe(false);
	});

	it("a hook defined through the run's view after the run has its own tree stays in the run", async () => {
		const before = util.inspect(api);
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("added", path.join(base, "x"));
			Object.defineProperty(view, util.inspect.custom, { value: () => "M", writable: true, configurable: true });
		});
		expect(util.inspect(api)).toBe(before);
		expect(Reflect.ownKeys(api).includes(util.inspect.custom)).toBe(false);
	});

	it("a module writing it on its self in a run with a tree of its own stays in the run", async () => {
		const before = util.inspect(api);
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("added", path.join(base, "x"));
			expect(await api.writer.writeHookOnSelf()).toBe("ran");
		});
		expect(util.inspect(api)).toBe(before);
	});

	it("a delete of a hook the host wrote leaves the instance's print", async () => {
		api[util.inspect.custom] = () => "H";
		expect(util.inspect(api)).toBe("H");
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("added", path.join(base, "x"));
			expect(delete view[util.inspect.custom]).toBe(true);
		});
		expect(util.inspect(api)).toBe("H");
	});
});

describe.each(getMatrixConfigs({}))("the run reads back what it writes on the root > $name", ({ mode, runtime }) => {
	/** @type {string|undefined} The instance base this test wrote. */
	let base;
	/** @type {object|undefined} The instance. */
	let api;

	beforeEach(async () => {
		base = await writeBase(path.join("tmp", "root-inspect-hook-run-tree", `back-${mode}-${runtime}-${process.pid}-${Date.now()}`));
		api = await slothlet({ base, mode, runtime, silent: true });
	});

	afterEach(async () => {
		await api?.shutdown?.();
		api = undefined;
		if (base !== undefined) await rm(base, { recursive: true, force: true });
		base = undefined;
	});

	it("a member the run writes on the root reads back through the view and a module's self", async () => {
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("added", path.join(base, "x"));
			view.foo = 1;
			expect(view.foo).toBe(1);
			expect("foo" in view).toBe(true);
			expect(Reflect.getOwnPropertyDescriptor(view, "foo")).toEqual({
				value: 1,
				writable: true,
				enumerable: true,
				configurable: true
			});
			expect(Reflect.ownKeys(view).includes("foo")).toBe(true);
			expect(await api.writer.readFoo()).toBe(1);
			expect(await api.writer.hasFoo()).toBe(true);
			expect((await api.writer.describeFoo()).value).toBe(1);
		});
		expect(api.foo).toBeUndefined();
		expect("foo" in api).toBe(false);
	});

	it("a member the run defines on the root reads back through the view and a module's self", async () => {
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("added", path.join(base, "x"));
			Object.defineProperty(view, "bar", { value: 12, writable: true, enumerable: true, configurable: true });
			expect(view.bar).toBe(12);
			expect(await api.writer.readBar()).toBe(12);
		});
		expect(api.bar).toBeUndefined();
	});

	it("a delete in the run of a member the run wrote takes it off the run's reads", async () => {
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("added", path.join(base, "x"));
			view.foo = 1;
			expect(delete view.foo).toBe(true);
			expect(view.foo).toBeUndefined();
			expect("foo" in view).toBe(false);
			expect(await api.writer.readFoo()).toBeUndefined();
		});
		expect(api.foo).toBeUndefined();
	});

	it("a delete in the run of a member the host wrote takes it off the run's reads and leaves the instance's", async () => {
		api.host = 9;
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("added", path.join(base, "x"));
			expect(view.host).toBe(9);
			expect(delete view.host).toBe(true);
			expect(view.host).toBeUndefined();
			expect("host" in view).toBe(false);
			expect(await api.writer.readHost()).toBeUndefined();
		});
		expect(api.host).toBe(9);
	});

	it("a member written before the run has a tree of its own reads back after it", async () => {
		await api.slothlet.context.run.self({}, async (view) => {
			view.early = 3;
			expect(view.early).toBe(3);
			await view.slothlet.api.add("added", path.join(base, "x"));
			expect(view.early).toBe(3);
			expect(await api.writer.readEarly()).toBe(3);
		});
		expect(api.early).toBeUndefined();
	});

	it("a hook written before the run has a tree of its own reads back after it", async () => {
		const before = util.inspect(api);
		await api.slothlet.context.run.self({}, async (view) => {
			view[util.inspect.custom] = () => "M";
			await view.slothlet.api.add("added", path.join(base, "x"));
			expect(util.inspect(view)).toBe("M");
			expect(view[util.inspect.custom]()).toBe("M");
			expect(await api.writer.callHook()).toBe("M");
		});
		expect(util.inspect(api)).toBe(before);
	});

	it("a member a module writes on its self reads back through the view and the module's self", async () => {
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("added", path.join(base, "x"));
			expect(await api.writer.writeFooOnSelf()).toBe(11);
			expect(await api.writer.readFoo()).toBe(11);
			expect(view.foo).toBe(11);
		});
		expect(api.foo).toBeUndefined();
	});

	it("a hook the run writes reads back as the run's through the view and a module's self", async () => {
		const before = util.inspect(api);
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("added", path.join(base, "x"));
			view[util.inspect.custom] = () => "M";
			expect(util.inspect(view)).toBe("M");
			expect(view[util.inspect.custom]()).toBe("M");
			expect(util.inspect.custom in view).toBe(true);
			const described = Reflect.getOwnPropertyDescriptor(view, util.inspect.custom);
			expect(typeof described.value).toBe("function");
			expect(described.writable).toBe(true);
			expect(described.configurable).toBe(true);
			expect(await api.writer.callHook()).toBe("M");
		});
		expect(util.inspect(api)).toBe(before);
		expect(Reflect.ownKeys(api).includes(util.inspect.custom)).toBe(false);
	});

	it("a hook the run defines reads back as the run's through the view and a module's self", async () => {
		const before = util.inspect(api);
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("added", path.join(base, "x"));
			Object.defineProperty(view, util.inspect.custom, { value: () => "M", writable: true, configurable: true });
			expect(util.inspect(view)).toBe("M");
			expect(await api.writer.callHook()).toBe("M");
		});
		expect(util.inspect(api)).toBe(before);
	});

	it("a hook a module writes on its self reads back as the run's through the view and the module's self", async () => {
		const before = util.inspect(api);
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("added", path.join(base, "x"));
			expect(await api.writer.writeHookOnSelf()).toBe("ran");
			expect(await api.writer.callHook()).toBe("Z");
			expect(util.inspect(view)).toBe("Z");
			expect(view[util.inspect.custom]()).toBe("Z");
		});
		expect(util.inspect(api)).toBe(before);
	});

	it("a delete in the run of the hook the run wrote gives the print back as it was", async () => {
		const before = util.inspect(api);
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("added", path.join(base, "x"));
			view[util.inspect.custom] = () => "M";
			expect(util.inspect(view)).toBe("M");
			expect(delete view[util.inspect.custom]).toBe(true);
			const printed = util.inspect(view);
			expect(printed).not.toBe("M");
			expect(printed).toContain("one: 1");
			expect(util.inspect.custom in view).toBe(false);
		});
		expect(util.inspect(api)).toBe(before);
	});

	it("a delete in the run of a hook the host wrote leaves the run's reads the instance's", async () => {
		const hook = () => "H";
		api[util.inspect.custom] = hook;
		expect(util.inspect(api)).toBe("H");
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("added", path.join(base, "x"));
			expect(util.inspect(view)).toBe("H");
			expect(delete view[util.inspect.custom]).toBe(true);
			expect(view[util.inspect.custom]).toBeUndefined();
			expect(util.inspect.custom in view).toBe(false);
			expect(Reflect.getOwnPropertyDescriptor(view, util.inspect.custom)).toBeUndefined();
			expect(await api.writer.callHook()).not.toBe("H");
		});
		expect(util.inspect(api)).toBe("H");
		expect(api[util.inspect.custom]).toBe(hook);
	});
});

describe.each(getMatrixConfigs({}))("a hook that is not a function is an ordinary member > $name", ({ mode, runtime }) => {
	/** @type {string|undefined} The instance base this test wrote. */
	let base;
	/** @type {object|undefined} The instance. */
	let api;

	beforeEach(async () => {
		base = await writeBase(path.join("tmp", "root-inspect-hook-run-tree", `plain-${mode}-${runtime}-${process.pid}-${Date.now()}`));
		api = await slothlet({ base, mode, runtime, silent: true });
	});

	afterEach(async () => {
		await api?.shutdown?.();
		api = undefined;
		if (base !== undefined) await rm(base, { recursive: true, force: true });
		base = undefined;
	});

	it.each([
		["undefined", "Symbol(nodejs.util.inspect.custom): undefined"],
		["null", "Symbol(nodejs.util.inspect.custom): null"],
		["a number", "Symbol(nodejs.util.inspect.custom): 42"],
		["a string", "Symbol(nodejs.util.inspect.custom): 's'"],
		["an object", "Symbol(nodejs.util.inspect.custom): {}"]
	])("a hook written that is %s leaves the print with the members and lists the symbol", (name, line) => {
		api[util.inspect.custom] =
			name === "undefined" ? undefined : name === "null" ? null : name === "a number" ? 42 : name === "a string" ? "s" : {};
		const printed = util.inspect(api);
		// The members are still the print's, and the symbol is listed with its value, as a plain object lists it.
		expect(printed).toContain("one: 1");
		expect(printed).toContain(line);
		expect(Reflect.ownKeys(api).includes(util.inspect.custom)).toBe(true);
	});

	it.each([
		["undefined", "Symbol(nodejs.util.inspect.custom): undefined"],
		["null", "Symbol(nodejs.util.inspect.custom): null"]
	])("a hook defined that is %s leaves the print with the members and lists the symbol", (name, line) => {
		Object.defineProperty(api, util.inspect.custom, {
			value: name === "undefined" ? undefined : null,
			writable: true,
			enumerable: true,
			configurable: true
		});
		const printed = util.inspect(api);
		expect(printed).toContain("one: 1");
		expect(printed).toContain(line);
		expect(Reflect.ownKeys(api).includes(util.inspect.custom)).toBe(true);
	});

	it("a hook that is not a function written or defined in a run with a tree of its own stays in the run", async () => {
		const before = util.inspect(api);
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("added", path.join(base, "x"));
			view[util.inspect.custom] = 42;
		});
		expect(util.inspect(api)).toBe(before);
		await api.slothlet.context.run.self({}, async (view) => {
			await view.slothlet.api.add("added2", path.join(base, "x"));
			Object.defineProperty(view, util.inspect.custom, { value: 42, writable: true, enumerable: true, configurable: true });
		});
		expect(util.inspect(api)).toBe(before);
	});

	it("deleting a hook that is not a function gives the print back as it was", () => {
		const before = util.inspect(api);
		api[util.inspect.custom] = 42;
		expect(delete api[util.inspect.custom]).toBe(true);
		expect(util.inspect(api)).toBe(before);
	});
});
