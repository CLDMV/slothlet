/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/unified-wrapper/materialize-adopt-reach.test.vitest.mjs
 *	@Date: 2026-11-28T14:00:00-08:00 (1795903200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T14:00:00-08:00 (1795903200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module shapes that reach the less common paths of unified-wrapper/materialize.mjs, each checked
 * against what plain JavaScript gives for the same module.
 *
 * @description
 * - A function that holds itself as a member (`fn.me = fn`), in a folder or as the root, is not adopted as its own
 *   child; the member still calls the function.
 * - A function with a builtin member (a Map, a Date) keeps it on the function's own value.
 * - A lazy module whose value is null or undefined loads as that value with `debug.wrapper` on, which runs the
 *   load-complete debug line on a value with no keys.
 * - A lazy folder whose file throws at load rejects with that error with `debug.wrapper` on, which runs the
 *   load-error debug line.
 * - An eager module reloaded to a null value, with `debug.wrapper` on, runs the set-value debug line on null.
 *
 * The `string` api path matters: the wrapper's debug lines only fire for that path.
 *
 * @module tests/vitests/suites/unified-wrapper/materialize-adopt-reach
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { join, resolve, dirname } from "node:path";
import slothlet from "@cldmv/slothlet";
import { suppressSlothletDebugOutput } from "../../setup/vitest-helper.mjs";

// These tests turn on debug.wrapper; its lines are not what they check.
suppressSlothletDebugOutput();

/** Unique fixture root under the project tmp folder. @param {string} tag @returns {string} */
function makeRoot(tag) {
	return resolve("tmp", `slothlet-materialize-reach-${tag}-${Date.now()}-${Math.random().toString(36).slice(2)}`);
}

/** Write a fixture file, creating parent dirs. @param {string} filePath @param {string} code @returns {Promise<void>} */
async function writeModule(filePath, code) {
	await mkdir(dirname(filePath), { recursive: true });
	await writeFile(filePath, code);
}

describe.each([{ mode: "eager" }, { mode: "lazy" }])("materialize: function members ($mode)", ({ mode }) => {
	let root;
	let api;

	beforeEach(() => {
		root = makeRoot(`fn-${mode}`);
	});

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
		await rm(root, { recursive: true, force: true });
	});

	/**
	 * Boot a base holding `box/tool.mjs` (the given code) and a sibling file, so `api.box.tool` is the function.
	 * @param {string} code - Source of box/tool.mjs.
	 * @returns {Promise<Function>} The `api.box.tool` node, loaded.
	 */
	async function bootTool(code) {
		await writeModule(join(root, "box", "tool.mjs"), code);
		await writeModule(join(root, "box", "other.mjs"), "export const v = 1;\n");
		api = await slothlet({ base: root, mode });
		// Calling the leaf loads it in lazy mode; the node read after that is the loaded one.
		expect(await api.box.tool()).toBe(1);
		return api.box.tool;
	}

	it("a function that holds itself as a member calls through it, as in plain JS", async () => {
		const tool = await bootTool("function tool() { return 1; }\ntool.me = tool;\ntool.label = 'tool';\nexport default tool;\n");

		// Plain JS: tool.me is tool, so calling it calls tool.
		expect(typeof tool.me).toBe("function");
		expect(await tool.me()).toBe(1);
		expect(tool.label).toBe("tool");
		expect(tool.me).toBe(tool);
	});

	it("a function's builtin members keep their kind and contents, as in plain JS", async () => {
		const tool = await bootTool(
			"function tool() { return 1; }\ntool.cache = new Map([[1, 2]]);\ntool.when = new Date(0);\nexport default tool;\n"
		);

		expect(tool.cache instanceof Map).toBe(true);
		expect(tool.cache.get(1)).toBe(2);
		expect(tool.when instanceof Date).toBe(true);
		expect(tool.when.getTime()).toBe(0);
	});
});

describe.each([{ mode: "eager" }, { mode: "lazy" }])("materialize: a root function that holds itself ($mode)", ({ mode }) => {
	let root;
	let api;

	beforeEach(() => {
		root = makeRoot(`rootfn-${mode}`);
	});

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
		await rm(root, { recursive: true, force: true });
	});

	it("calls through its self member, as in plain JS", async () => {
		await writeModule(join(root, "tool.mjs"), "function tool() { return 1; }\ntool.me = tool;\nexport default tool;\n");
		await writeModule(join(root, "other.mjs"), "export const v = 1;\n");
		api = await slothlet({ base: root, mode });

		expect(await api()).toBe(1);
		expect(typeof api.me).toBe("function");
		expect(await api.me()).toBe(1);
	});
});

describe("materialize: debug.wrapper on the string path", () => {
	let root;
	let api;

	beforeEach(() => {
		root = makeRoot("debug");
	});

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
		await rm(root, { recursive: true, force: true });
	});

	it.each([
		["null", "export default null;\n", null],
		["undefined", "export default undefined;\n", undefined]
	])("a lazy module whose value is %s loads as that value", async (_name, code, expected) => {
		// A root-level file loads with the tree; one in a folder of its own loads on first read.
		await writeModule(join(root, "string", "string.mjs"), code);
		await writeModule(join(root, "other.mjs"), "export const w = 1;\n");
		api = await slothlet({ base: root, mode: "lazy", debug: { wrapper: true }, silent: true });

		// Plain JS: the module's default is that value. The node is read after the load, not taken from the await.
		await api.string;
		expect(api.string).toBe(expected);
	});

	it("a lazy folder whose file throws at load rejects with that error", async () => {
		await writeModule(join(root, "string", "broken.mjs"), "throw new Error('boom at load');\nexport const x = 1;\n");
		await writeModule(join(root, "other.mjs"), "export const w = 1;\n");
		api = await slothlet({ base: root, mode: "lazy", debug: { wrapper: true }, silent: true });

		// Plain JS: importing the file throws its error.
		await expect(Promise.resolve().then(() => api.string.broken.x)).rejects.toThrow(/boom at load/);
	});

	it("an eager module reloaded to a null value reads null", async () => {
		const file = join(root, "string.mjs");
		await writeModule(file, "export default { v: 1 };\n");
		await writeModule(join(root, "other.mjs"), "export const w = 1;\n");
		api = await slothlet({ base: root, mode: "eager", debug: { wrapper: true }, silent: true });
		expect(api.string.v).toBe(1);

		await writeFile(file, "export default null;\n");
		await api.slothlet.reload();

		// Plain JS: a fresh import of the file gives null.
		expect(api.string).toBe(null);
	});
});
