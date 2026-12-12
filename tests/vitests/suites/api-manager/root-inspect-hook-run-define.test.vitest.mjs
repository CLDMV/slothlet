/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/root-inspect-hook-run-define.test.vitest.mjs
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
 * @fileoverview An inspect hook defined on a full run's root stays in the run, as a written one and every other name
 * do (#1380).
 *
 * @description
 * The issue's repro: a hook defined on the run's root view lands on the instance and survives the run, where every
 * other name the run defines stays in it. The rows define the hook and a control symbol on the run's root the same
 * way and compare: both answer inside the run, both are gone after it, a delete in the run takes the hook away, a
 * module defines it on its `self` in a host's run and in a run of its own, a nested run keeps it in the inner run.
 * @module tests/vitests/suites/api-manager/root-inspect-hook-run-define
 */
import util from "node:util";
import path from "node:path";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { describe, it, expect, afterEach, beforeEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

/**
 * A fresh instance base: a folder with one member file, and a module that defines the hook on its `self` in a run.
 * @param {string} dir - The base directory to write.
 * @returns {Promise<string>} The base path.
 */
async function writeBase(dir) {
	await mkdir(path.join(dir, "ns"), { recursive: true });
	await writeFile(path.join(dir, "ns", "one.mjs"), "export const one = 1;\n", "utf8");
	await writeFile(
		path.join(dir, "writer.mjs"),
		[
			'import { self } from "@cldmv/slothlet/runtime";',
			'import util from "node:util";',
			"",
			"export function defineHookOnSelf() {",
			'\tObject.defineProperty(self, util.inspect.custom, { value: () => "Z", writable: true, configurable: true });',
			'\treturn "ran";',
			"}",
			"",
			"export function defineHookInOwnRun() {",
			"\treturn self.slothlet.context.run.self({}, (view) => {",
			'\t\tObject.defineProperty(view, util.inspect.custom, { value: () => "Z", writable: true, configurable: true });',
			'\t\treturn "ran";',
			"\t});",
			"}",
			""
		].join("\n"),
		"utf8"
	);
	return dir;
}

// A define with `configurable: false` inside a full run is refused at every level — thrown at the call at the root
// and below it, and run() rejects when the callback lets it propagate. Reported to the coordinator as its own issue
// (the run's handling of non-configurable defines); a row for it is deliberately left out here.
describe.each(getMatrixConfigs({}))("a hook defined on a full run's root (#1380) > $name", ({ mode, runtime }) => {
	/** @type {string|undefined} The instance base this test wrote. */
	let base;
	/** @type {object|undefined} The instance. */
	let api;

	beforeEach(async () => {
		base = await writeBase(path.join("tmp", "root-inspect-hook-run-define", `${mode}-${runtime}-${process.pid}-${Date.now()}`));
		api = await slothlet({ base, mode, runtime, silent: true });
	});

	afterEach(async () => {
		await api?.shutdown?.();
		api = undefined;
		if (base !== undefined) await rm(base, { recursive: true, force: true });
		base = undefined;
	});

	it("stays in the run and is gone after it, as another symbol defined there is", async () => {
		const other = Symbol("other");
		const before = util.inspect(api);
		await api.slothlet.context.run.self({}, (view) => {
			Object.defineProperty(view, util.inspect.custom, { value: () => "Z", writable: true, configurable: true });
			Object.defineProperty(view, other, { value: () => "S", writable: true, configurable: true });
			expect(view[util.inspect.custom]()).toBe("Z");
			expect(view[other]()).toBe("S");
		});
		expect(util.inspect(api)).toBe(before);
		expect(Reflect.ownKeys(api).includes(util.inspect.custom)).toBe(false);
		expect(Reflect.ownKeys(api).includes(other)).toBe(false);
	});

	it("a delete of it in the run takes it away", async () => {
		const before = util.inspect(api);
		await api.slothlet.context.run.self({}, (view) => {
			Object.defineProperty(view, util.inspect.custom, { value: () => "Z", writable: true, configurable: true });
			expect(delete view[util.inspect.custom]).toBe(true);
			expect(view[util.inspect.custom]).toBeUndefined();
		});
		expect(util.inspect(api)).toBe(before);
	});

	it("a module defining it on its self in a host's run stays in the run", async () => {
		const before = util.inspect(api);
		await api.slothlet.context.run.self({}, () => api.writer.defineHookOnSelf());
		expect(util.inspect(api)).toBe(before);
	});

	it("a module opening a run of its own keeps it in that run", async () => {
		const before = util.inspect(api);
		await api.writer.defineHookInOwnRun();
		expect(util.inspect(api)).toBe(before);
	});

	it("in a nested run it stays in the inner run", async () => {
		const before = util.inspect(api);
		await api.slothlet.context.run.self({}, () =>
			api.slothlet.context.run.self({}, (inner) => {
				Object.defineProperty(inner, util.inspect.custom, { value: () => "Z", writable: true, configurable: true });
				expect(inner[util.inspect.custom]()).toBe("Z");
			})
		);
		expect(util.inspect(api)).toBe(before);
	});
});
