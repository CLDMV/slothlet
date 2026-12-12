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
 * @fileoverview A hook a run with a tree of its own writes stays in the run, and a hook that is not a function is an
 * ordinary member (#1380 review).
 *
 * @description
 * Once a run has a tree of its own, a hook written or defined on its root view lands on the instance and survives
 * it, where every other name the run writes stays in it, and a delete in the run takes a hook the host wrote off the
 * instance's print. The rows write and define the hook in such a run — through the view and through a module's
 * `self` — and delete a hook the host wrote, each compared with the api's print outside the run. A value written or
 * defined for the hook that is not a function is an ordinary symbol member, as on a plain object: the print keeps
 * the members and lists the symbol with its value, and deleting it gives the print back as it was.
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
