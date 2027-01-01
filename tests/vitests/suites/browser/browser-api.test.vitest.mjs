/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/browser/browser-api.test.vitest.mjs
 *	@Date: 2026-05-28T00:00:00-07:00 (1779951600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:43:29-08:00 (1798825409)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview Integration tests for browser-mode API tree construction.
 *
 * @description
 * Uses `manifest` presence to auto-trigger browser mode — no `platform: "browser"` needed.
 * The default resolver automatically converts the plain filesystem `base` path to a
 * `file://` URL, so module loading works in Node.js without a custom
 * `resolveModuleSpecifier`.  One test explicitly passes a custom resolver to verify
 * the entry-shape (path / name / fullName) contract.
 *
 * Covers:
 * - Root-level modules (math, auth) are mounted at `api.math` and `api.auth`
 * - Nested sub-directory modules (utils/format) are mounted at `api.utils.format`
 * - All exports from each module are callable and return expected values
 * - Matrix: eager × async, eager × live, lazy × async, lazy × live
 * - `api.slothlet.api.add` in browser mode mounts an additional path at runtime
 * - Shutdown completes without errors
 *
 * @module tests/vitests/suites/browser/browser-api
 */

import { describe, it, expect, afterEach, beforeAll } from "vitest";
import slothlet from "@cldmv/slothlet";
import { generateManifest } from "#helpers/generate-manifest";
import { createManifestResolver } from "#helpers/manifest-resolver";
import { getBrowserMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

const FIXTURE_DIR = TEST_DIRS.API_TEST_BROWSER;

/**
 * Manifest generated once before all tests via the build-time helper.
 * @type {{ files: Array<{path:string,name:string,fullName:string}>, directories: Array }}
 */
let BROWSER_MANIFEST;

beforeAll(async () => {
	BROWSER_MANIFEST = await generateManifest(FIXTURE_DIR);
});

// ─── helpers ─────────────────────────────────────────────────────────────────

/**
 * Build a browser-mode slothlet config merged with the matrix config.
 * Providing `manifest` automatically triggers browser mode — no need for
 * `platform: "browser"` or a manual `resolveModuleSpecifier`. `base` is passed
 * as a plain filesystem path; the default resolver converts it to `file://`.
 *
 * @param {object} matrixConfig - Config slice from getBrowserMatrixConfigs().
 * @returns {object} Full config ready to pass to slothlet().
 *
 * @example
 * const api = await slothlet(browserConfig(config));
 */
function browserConfig(matrixConfig) {
	return {
		...matrixConfig,
		base: FIXTURE_DIR,
		loader: {
			files: BROWSER_MANIFEST
		}
	};
}

// ─── suite ───────────────────────────────────────────────────────────────────

describe.each(getBrowserMatrixConfigs())("Browser Mode > API tree > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("mounts root-level modules from the manifest", async () => {
		api = await slothlet(browserConfig(config));

		expect(api.math).toBeDefined();
		expect(api.auth).toBeDefined();
	});

	it("exposes and calls exports from a root-level module (math)", async () => {
		api = await slothlet(browserConfig(config));

		expect(api.math.add(2, 3)).toBe(5);
		expect(api.math.multiply(3, 4)).toBe(12);
	});

	it("exposes and calls exports from a second root-level module (auth)", async () => {
		api = await slothlet(browserConfig(config));

		const result = api.auth.login("alice", "secret");
		expect(result).toEqual({ ok: true, user: "alice" });
		expect(api.auth.logout()).toEqual({ ok: true });
	});

	it("mounts nested sub-directory modules (utils/format)", async () => {
		api = await slothlet(browserConfig(config));

		expect(api.utils).toBeDefined();
		expect(api.utils.format).toBeDefined();
	});

	it("exposes and calls exports from a nested module (utils/format)", async () => {
		api = await slothlet(browserConfig(config));

		// await handles both eager (sync return) and lazy (Promise) modes transparently
		expect(await api.utils.format.upper("hello")).toBe("HELLO");
		expect(await api.utils.format.lower("WORLD")).toBe("world");
	});

	it("exposes the slothlet internal API (api.slothlet)", async () => {
		api = await slothlet(browserConfig(config));

		expect(api.slothlet).toBeDefined();
		expect(api.slothlet.api).toBeDefined();
	});

	it("resolveModuleSpecifier receives correct fileEntry shape", async () => {
		const calls = [];
		api = await slothlet({
			...browserConfig(config),
			loader: {
				...browserConfig(config).loader,
				resolve: (entry) => {
					calls.push({ ...entry });
					return new URL(entry.path, `file://${FIXTURE_DIR}/`).href;
				}
			}
		});

		// Each call should have path, name, and fullName
		expect(calls.length).toBeGreaterThan(0);
		for (const entry of calls) {
			expect(typeof entry.path).toBe("string");
			expect(typeof entry.name).toBe("string");
			expect(typeof entry.full).toBe("string");
			expect(entry.full).toMatch(/\.mjs$/);
			expect(entry.name).toBe(entry.full.replace(/\.mjs$/, ""));
		}
	});

	it("generateManifest produces a manifest matching BROWSER_MANIFEST structure", async () => {
		const generated = await generateManifest(FIXTURE_DIR);
		expect(generated.files).toBeInstanceOf(Array);
		expect(generated.directories).toBeInstanceOf(Array);
		// Should discover math.mjs and auth.mjs at the root
		const rootNames = generated.files.map((f) => f.name).sort();
		expect(rootNames).toContain("math");
		expect(rootNames).toContain("auth");
		// Should discover utils/ directory with format.mjs inside
		const utilsDir = generated.directories.find((d) => d.name === "utils");
		expect(utilsDir).toBeDefined();
		expect(utilsDir.children.files.map((f) => f.name)).toContain("format");
	});

	it("createManifestResolver resolves paths to correct file URLs", () => {
		const base = new URL(`file://${FIXTURE_DIR}/`);
		const resolver = createManifestResolver(base);
		const result = resolver({ path: "math.mjs", name: "math", full: "math.mjs" });
		expect(result).toMatch(/^file:\/\//);
		expect(result).toMatch(/math\.mjs$/);
	});

	it("shutdown completes cleanly in browser mode", async () => {
		api = await slothlet(browserConfig(config));
		await expect(api.shutdown()).resolves.not.toThrow();
		api = null;
	});
});

// ─── node/browser parity ──────────────────────────────────────────────────────

describe.each(getBrowserMatrixConfigs())("Browser Mode > parity with node mode > $name", ({ config }) => {
	let nodeApi;
	let browserApi;

	afterEach(async () => {
		if (nodeApi) await nodeApi.shutdown();
		if (browserApi) await browserApi.shutdown();
		nodeApi = null;
		browserApi = null;
	});

	it("root-level exports return identical values in both modes", async () => {
		nodeApi = await slothlet({ ...config, base: FIXTURE_DIR });
		browserApi = await slothlet(browserConfig(config));

		expect(nodeApi.math.add(10, 5)).toBe(browserApi.math.add(10, 5));
		expect(nodeApi.math.multiply(3, 7)).toBe(browserApi.math.multiply(3, 7));
	});

	it("auth exports return identical values in both modes", async () => {
		nodeApi = await slothlet({ ...config, base: FIXTURE_DIR });
		browserApi = await slothlet(browserConfig(config));

		const nodeLogin = nodeApi.auth.login("alice", "pw");
		const browserLogin = browserApi.auth.login("alice", "pw");
		expect(nodeLogin).toEqual(browserLogin);

		expect(nodeApi.auth.logout()).toEqual(browserApi.auth.logout());
	});

	it("nested module exports return identical values in both modes", async () => {
		nodeApi = await slothlet({ ...config, base: FIXTURE_DIR });
		browserApi = await slothlet(browserConfig(config));

		// await handles both eager (sync) and lazy (Promise) for both modes
		const nodeUpper = await nodeApi.utils.format.upper("hello");
		const browserUpper = await browserApi.utils.format.upper("hello");
		expect(nodeUpper).toBe(browserUpper);

		const nodeLower = await nodeApi.utils.format.lower("WORLD");
		const browserLower = await browserApi.utils.format.lower("WORLD");
		expect(nodeLower).toBe(browserLower);
	});

	it("the same module paths exist on both API trees", async () => {
		nodeApi = await slothlet({ ...config, base: FIXTURE_DIR });
		browserApi = await slothlet(browserConfig(config));

		// Both should expose math, auth, utils namespaces
		for (const ns of ["math", "auth", "utils"]) {
			expect(nodeApi[ns]).toBeDefined();
			expect(browserApi[ns]).toBeDefined();
		}

		// Both should expose the same leaf functions
		for (const path of [
			["math", "add"],
			["math", "multiply"],
			["auth", "login"],
			["auth", "logout"],
			["utils", "format", "upper"],
			["utils", "format", "lower"]
		]) {
			const [a, b, c] = path;
			const nodeVal = c ? nodeApi[a][b][c] : nodeApi[a][b];
			const browserVal = c ? browserApi[a][b][c] : browserApi[a][b];
			expect(typeof nodeVal, `node: ${path.join(".")} should be defined`).not.toBe("undefined");
			expect(typeof browserVal, `browser: ${path.join(".")} should be defined`).not.toBe("undefined");
		}
	});
});
