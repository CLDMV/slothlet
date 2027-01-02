/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-lone-value-again.test.vitest.mjs
 *	@Date: 2026-12-27T21:41:10-08:00 (1798436470)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:45:11-08:00 (1798825511)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A mount whose file default-exports a number, a string or another lone value takes the file's value at every
 * reload, however often and whatever it started as (#2531, #2535).
 * @module tests/vitests/suites/lifecycle/reload-lone-value-again
 */

import path from "node:path";
import { rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const MOUNTS = ["q.t", "t"];
const RELOADS = [
	["by path", (api, at) => api.slothlet.api.reload(at)],
	["by id", (api) => api.slothlet.api.reload("B")],
	["in full", (api) => api.slothlet.reload()]
];
/** Each file is its default export as source and what a fresh load of it gives. A function is called. */
const NUL = ["null", null];
const UNDEF = ["undefined", undefined];
const ONE = ["1", 1];
const SEVEN = ["7", 7];
const X = ['"x"', "x"];
const OBJECT = ["{ k: 1, l: 2 }", { k: 1, l: 2 }];
const OTHER = ["{ k: 3 }", { k: 3 }];
const FUNCTION = ["() => 9", "function 9"];
const SEQUENCES = [
	["1 to a string", [ONE, X]],
	["a string to 1", [X, ONE]],
	["1 to null", [ONE, NUL]],
	["0 to 7", [["0", 0], SEVEN]],
	["an empty string to 7", [['""', ""], SEVEN]],
	["false to 7", [["false", false], SEVEN]],
	["a string to 7", [X, SEVEN]],
	["undefined to 7", [UNDEF, SEVEN]],
	["an array to 7", [["[1, 2]", { 0: 1, 1: 2 }], SEVEN]],
	["null, 1, an object", [NUL, ONE, OBJECT]],
	["1, a string, null, a function", [ONE, X, NUL, FUNCTION]],
	["through every kind", [NUL, ONE, OBJECT, NUL, FUNCTION, X, UNDEF, OTHER]]
];
const CASES = MOUNTS.flatMap((at) =>
	RELOADS.flatMap(([kind, reload]) => SEQUENCES.map(([label, files]) => [label, at, kind, files, reload]))
);
const PLACES = MOUNTS.flatMap((at) => RELOADS.map(([kind, reload]) => [at, kind, reload]));

/**
 * Read a path of the api.
 * @param {object} api - The api.
 * @param {string} at - The path.
 * @returns {*} What is there.
 */
function get(api, at) {
	return at.split(".").reduce((node, key) => node[key], api);
}

/**
 * Load a mount and read it as plain data.
 * @param {object} api - The api.
 * @param {string} at - The mount.
 * @param {*} expected - What is expected, which says whether to call it.
 * @returns {Promise<*>} A primitive, the members of an object, or what a function answers.
 */
async function seen(api, at, expected) {
	await get(api, at);
	const value = get(api, at);
	if (typeof expected === "string" && expected.startsWith("function ")) return `function ${await value()}`;
	if (value === null || (typeof value !== "object" && typeof value !== "function")) return value;
	return Object.fromEntries(Object.keys(value).map((key) => [key, value[key]]));
}

describe.each(CONFIGS)("a lone default export reloaded again and again ($mode, $runtime)", (config) => {
	let api = null;
	let dirs = [];

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
		for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
		dirs = [];
	});

	/**
	 * Mount one file.
	 * @param {string} at - The mount.
	 * @param {string} source - The file's default export.
	 * @returns {Promise<(next: string) => void>} Writes the file anew.
	 */
	async function boot(at, source) {
		const base = makeTestTmpDirSync("reload-lone-value-again-base");
		const mod = makeTestTmpDirSync("reload-lone-value-again-mod");
		dirs = [base, mod];
		writeFileSync(path.join(base, "z.mjs"), "export const z = 1;\n");
		const write = (next) => writeFileSync(path.join(mod, "t.mjs"), `export default ${next};\n`);
		write(source);
		api = await slothlet({ base, ...config, silent: true });
		await api.slothlet.api.add(at, mod, { id: "B" });
		return write;
	}

	it.each(CASES)("follows %s at %s, reloaded %s", async (_label, at, _kind, files, reload) => {
		const [[source, first], ...later] = files;
		const write = await boot(at, source);
		expect(await seen(api, at, first)).toEqual(first);
		for (const [next, value] of later) {
			write(next);
			await reload(api, at);
			expect(await seen(api, at, value)).toEqual(value);
		}
	});

	it.each(PLACES)("follows a folder that becomes a lone value at %s, reloaded %s", async (at, _kind, reload) => {
		const write = await boot(at, "{ k: 1 }");
		writeFileSync(path.join(dirs[1], "u.mjs"), "export const u = 1;\n");
		await reload(api, at);
		await get(api, at);
		rmSync(path.join(dirs[1], "u.mjs"));
		write("7");
		await reload(api, at);
		expect(await seen(api, at, 7)).toBe(7);
	});

	it.each(PLACES)("keeps a value the host wrote at %s, reloaded %s", async (at, _kind, reload) => {
		const write = await boot(at, "1");
		await get(api, at);
		const keys = at.split(".");
		const last = keys.pop();
		keys.reduce((node, key) => node[key], api)[last] = 5;
		write('"x"');
		await reload(api, at);
		expect(await seen(api, at, 5)).toBe(5);
	});

	it.each(PLACES)("gives a run open at %s its start's value, reloaded %s", async (at, _kind, reload) => {
		const write = await boot(at, "1");
		await get(api, at);
		let started;
		let release;
		const open = new Promise((resolve) => (started = resolve));
		const gate = new Promise((resolve) => (release = resolve));
		const running = api.slothlet.context.scope({
			context: {},
			isolation: "full",
			fn: async () => {
				const before = await seen(api, at, 1);
				started();
				await gate;
				return [before, await seen(api, at, 1)];
			}
		});
		await open;
		write("{ k: 1, l: 2 }");
		await reload(api, at);
		release();
		expect(await running).toEqual([1, 1]);
		expect(await seen(api, at, OBJECT[1])).toEqual(OBJECT[1]);
	});

	// A lone value takes no member, so the object's module is added first.
	it.each(RELOADS)("keeps another module's members when 1 becomes an object beside it, reloaded %s", async (_kind, reload) => {
		const base = makeTestTmpDirSync("reload-lone-value-again-base");
		const other = makeTestTmpDirSync("reload-lone-value-again-other");
		const mod = makeTestTmpDirSync("reload-lone-value-again-mod");
		dirs = [base, other, mod];
		writeFileSync(path.join(base, "z.mjs"), "export const z = 1;\n");
		writeFileSync(path.join(other, "t.mjs"), "export default { c: 1 };\n");
		writeFileSync(path.join(mod, "t.mjs"), "export default 1;\n");
		api = await slothlet({ base, ...config, silent: true });
		await api.slothlet.api.add("q.t", other, { id: "C" });
		await api.slothlet.api.add("q.t", mod, { id: "B" });
		await get(api, "q.t");
		writeFileSync(path.join(mod, "t.mjs"), "export default { k: 1, l: 2 };\n");
		await reload(api, "q.t");
		await get(api, "q.t");
		expect(api.q.t.c).toBe(1);
	});
});
