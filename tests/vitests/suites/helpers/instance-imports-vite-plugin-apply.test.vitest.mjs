/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/helpers/instance-imports-vite-plugin-apply.test.vitest.mjs
 *	@Date: 2026-12-08T00:00:00-08:00 (1796716800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-08T01:31:20-08:00 (1796722280)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview When the `@cldmv/slothlet/vite` plugin runs (`slothletInstanceImports()`, #1198): its `apply` holds it
 * to vitest's own runs — vite's `test` mode, or a process vitest started (`process.env.VITEST`) — and a plain `vite
 * build` of an app that carries the plugin in its config is left as it would be without it, its client bundles carrying
 * neither the host-script registration nor the loaded-by records.
 */

import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { build } from "vite";
import { VITE_HOST_SCRIPTS, VITE_LOADED_BY, slothletInstanceImports } from "#helpers/instance-imports";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

/**
 * Run a body with `process.env.VITEST` set to a value, or gone (`null`), and put it back after.
 * @param {string|null} value - The value to set, or `null` to clear the variable.
 * @param {Function} body - The body.
 * @returns {Promise<*>} What the body returned.
 */
const withVitestEnv = async (value, body) => {
	const had = Object.hasOwn(process.env, "VITEST");
	const was = process.env.VITEST;
	if (value === null) delete process.env.VITEST;
	else process.env.VITEST = value;
	try {
		return await body();
	} finally {
		if (had) process.env.VITEST = was;
		else delete process.env.VITEST;
	}
};

const dir = makeTestTmpDirSync("vite-plugin-apply");
beforeAll(() => {
	// A three-module app: the shape of the issue's repro, an entry importing a `.js` and a `.ts` module.
	fs.writeFileSync(
		path.join(dir, "index.html"),
		`<!doctype html>\n<html><body><script type="module" src="/main.js"></script></body></html>\n`
	);
	fs.writeFileSync(path.join(dir, "main.js"), `import { a } from "./a.js";\nimport { b } from "./b.ts";\ndocument.title = a + b;\n`);
	fs.writeFileSync(path.join(dir, "a.js"), `export const a = 1;\n`);
	fs.writeFileSync(path.join(dir, "b.ts"), `export const b = 2;\n`);
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

/**
 * Build the app with the plugin in the config, the way a consumer's `vite build` runs it, and hand the bundled code.
 * @param {string} mode - The mode vite runs with.
 * @returns {Promise<string>} The code of every bundled module.
 */
const bundle = async (mode) => {
	const result = await build({
		root: dir,
		configFile: false,
		logLevel: "silent",
		mode,
		plugins: [slothletInstanceImports()],
		build: { write: false }
	});
	const outputs = Array.isArray(result) ? result.flatMap((each) => each.output) : result.output;
	return outputs.map((entry) => (entry.type === "chunk" ? entry.code : (entry.source ?? ""))).join("\n");
};

describe("slothletInstanceImports() > apply (#1198)", () => {
	const plugin = slothletInstanceImports();

	it("runs under vitest: vite's test mode", async () => {
		await withVitestEnv(null, async () => {
			expect(plugin.apply(undefined, { command: "serve", mode: "test" })).toBe(true);
			expect(plugin.apply(undefined, { command: "build", mode: "test" })).toBe(true);
		});
	});

	it("runs when vitest started the process, whatever the mode", () => {
		return withVitestEnv("true", () => {
			expect(plugin.apply(undefined, { command: "build", mode: "production" })).toBe(true);
		});
	});

	it("stays out of vite's own commands", async () => {
		await withVitestEnv(null, async () => {
			expect(plugin.apply(undefined, { command: "build", mode: "production" })).toBe(false);
			expect(plugin.apply(undefined, { command: "serve", mode: "development" })).toBe(false);
		});
	});

	it("leaves a plain build's client bundles as they would be without the plugin", async () => {
		const code = await withVitestEnv(null, () => bundle("production"));
		expect(code).toContain("document.title");
		expect(code).not.toContain(VITE_HOST_SCRIPTS);
		expect(code).not.toContain(VITE_LOADED_BY);
		expect(code).not.toContain("virtual:slothlet-loaded-by");
	});

	it("still registers the host scripts and the loaded-by records of a build vite runs as vitest's", async () => {
		const code = await withVitestEnv(null, () => bundle("test"));
		expect(code).toContain(VITE_HOST_SCRIPTS);
		expect(code).toContain(VITE_LOADED_BY);
	});
});
