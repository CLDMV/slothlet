/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/reload-shared-lone-value.test.vitest.mjs
 *	@Date: 2026-12-27T22:38:57-08:00 (1798439937)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T22:38:57-08:00 (1798439937)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reload of a mount that another module or a value the host wrote shares with a lone default export leaves
 * what stands there, and a mount one module holds alone follows its file (#2530, #2531, #2535).
 * @module tests/vitests/suites/lifecycle/reload-shared-lone-value
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const COLLISIONS = ["merge", "replace"];

/** Two lone values under the default collision setting: the reload by path, by the upper module's id and by the lower's. */
const TWO_LONE = ["q.t", "C", "B"].flatMap((target) => ["null", "undefined"].map((next) => [next, target]));
const HOST_WRITES = COLLISIONS.flatMap((collision) =>
	["q.t", "B"].flatMap((target) => ["object", "function"].map((written) => [collision, written, target]))
);
const GIVEN_BACK = ["namespace", "function"].flatMap((under) => ["1", "{ k: 1 }", "null"].map((next) => [under, next]));

/**
 * Read `api.q.t`, loading it first.
 * @param {object} api - The api.
 * @returns {Promise<*>} What is there.
 */
async function read(api) {
	await api.q.t;
	return api.q.t;
}

describe.each(CONFIGS)("a reload of a lone default export that shares its mount ($mode, $runtime)", (config) => {
	let api = null;
	let dirs = [];

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
		for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
		dirs = [];
	});

	/**
	 * Load a base and mount one module per given file at `q.t`, in order.
	 * @param {string} collision - The collision setting.
	 * @param {Array<[string, string, string]>} modules - Each module's id, file name and source.
	 * @returns {Promise<Object<string, (source: string) => void>>} For each id, writes its file anew.
	 */
	async function boot(collision, modules) {
		const base = makeTestTmpDirSync("reload-shared-lone-value-base");
		dirs = [base];
		writeFileSync(path.join(base, "z.mjs"), "export const z = 1;\n");
		api = await slothlet({ base, ...config, silent: true, api: { collision } });
		const writers = {};
		for (const [id, name, source] of modules) {
			const dir = makeTestTmpDirSync(`reload-shared-lone-value-${id}`);
			dirs.push(dir);
			writers[id] = (next) => writeFileSync(path.join(dir, name), next);
			writers[id](source);
			await api.slothlet.api.add("q.t", dir, { id });
		}
		await read(api);
		return writers;
	}

	const lone = (value) => `export default ${value};\n`;

	it.each(TWO_LONE)("keeps the upper value when the lower null becomes %s, reloading %s", async (next, target) => {
		const write = await boot("merge", [
			["B", "t.mjs", lone("null")],
			["C", "t.mjs", lone("3")]
		]);
		expect(await read(api)).toBe(3);
		write.B(lone(next));
		await api.slothlet.api.reload(target);
		expect(await read(api)).toBe(3);
	});

	it("gives the upper value back when the lower null becomes an object, is reloaded by id and removed", async () => {
		const write = await boot("merge", [
			["B", "t.mjs", lone("null")],
			["C", "t.mjs", lone("3")]
		]);
		write.B(lone("{ m: 1 }"));
		await api.slothlet.api.reload("B");
		await read(api);
		await api.slothlet.api.remove("B");
		expect(await read(api)).toBe(3);
	});

	it.each(HOST_WRITES)(
		"goes through over a host write, collision %s, a host %s, the upper file becoming null, reloading %s",
		async (collision, written, target) => {
			const write = await boot(collision, [
				["C", "t.mjs", lone("{ c: 1 }")],
				["B", "t.mjs", lone("{ m: 1 }")]
			]);
			api.q.t = written === "function" ? () => "host" : { h: 1 };
			write.B(lone("null"));
			await expect(api.slothlet.api.reload(target)).resolves.not.toThrow();
			if (written === "function") expect(await api.q.t()).toBe("host");
		}
	);

	it.each(GIVEN_BACK)(
		"gives the lower module back under replace, a %s under a 1 that becomes %s, reloaded by path then removed",
		async (under, next) => {
			const lower =
				under === "namespace"
					? ["C", "x.mjs", "export const x = 1;\n"]
					: ["C", "t.mjs", 'export default function t() {\n\treturn "lower";\n}\n'];
			const write = await boot("replace", [lower, ["B", "t.mjs", lone("1")]]);
			write.B(lone(next));
			await api.slothlet.api.reload("q.t");
			await read(api);
			await api.slothlet.api.remove("B");
			await read(api);
			if (under === "namespace") expect(api.q.t.x).toBe(1);
			else expect(await api.q.t()).toBe("lower");
		}
	);
});

describe("the issues' examples", () => {
	let api = null;
	let root = null;

	afterEach(async () => {
		await api?.slothlet?.shutdown?.();
		api = null;
		if (root) rmSync(root, { recursive: true, force: true });
		root = null;
	});

	it.each(["ns.m", "ns"])("#2530: keeps the order of the keys, reloading %s", async (target) => {
		root = makeTestTmpDirSync("reload-shared-lone-value-2530");
		mkdirSync(path.join(root, "ns"), { recursive: true });
		const file = path.join(root, "ns", "m.mjs");
		writeFileSync(file, "export const a = 1;\nexport const b = 2;\nexport const c = 3;\n");
		writeFileSync(path.join(root, "ns", "other.mjs"), "export const o = 1;\n");
		api = await slothlet({ base: root, mode: "eager", silent: true, api: { mutations: { freeze: true } } });
		delete api.ns.m.c;
		Object.defineProperty(api.ns.m, "nc", { value: 1, enumerable: true, configurable: false });
		writeFileSync(file, "export const a = 10;\nexport const b = 20;\nexport const c = 30;\n");
		await api.slothlet.api.reload(target);
		expect(Object.keys(api.ns.m)).toEqual(["a", "b", "nc"]);
	});

	/**
	 * Mount one lone default export at `q.t`, change the file and reload the path.
	 * @param {string} mode - The loading mode.
	 * @param {string} first - The first default export, as source.
	 * @param {string} next - The next one.
	 * @returns {Promise<*>} What `api.q.t` is after the reload.
	 */
	async function changed(mode, first, next) {
		root = makeTestTmpDirSync("reload-shared-lone-value-issue");
		mkdirSync(path.join(root, "base"));
		mkdirSync(path.join(root, "mod"));
		writeFileSync(path.join(root, "base", "z.mjs"), "export const z = 1;\n");
		const file = path.join(root, "mod", "t.mjs");
		writeFileSync(file, `export default ${first};\n`);
		api = await slothlet({ base: path.join(root, "base"), mode, silent: true });
		await api.slothlet.api.add("q.t", path.join(root, "mod"), { id: "B" });
		await read(api);
		writeFileSync(file, `export default ${next};\n`);
		await api.slothlet.api.reload("q.t");
		return read(api);
	}

	it.each([
		["eager", "null", "1", 1],
		["lazy", "null", "1", 1],
		["eager", "null", "null", null],
		["lazy", "null", "null", null]
	])("#2531: %s, %s to %s", async (mode, first, next, value) => {
		expect(await changed(mode, first, next)).toBe(value);
	});

	it.each([
		["eager", "1", '"x"', "x"],
		["eager", '"x"', "1", 1],
		["lazy", "1", "null", null]
	])("#2535: %s, %s to %s", async (mode, first, next, value) => {
		expect(await changed(mode, first, next)).toBe(value);
	});
});
