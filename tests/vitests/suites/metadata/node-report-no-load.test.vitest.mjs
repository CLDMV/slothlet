/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/metadata/node-report-no-load.test.vitest.mjs
 *	@Date: 2026-12-18T12:53:12+00:00 (1797598392)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T13:16:53+00:00 (1797599813)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1533 — `slothlet.node()` on a dotted path through an unloaded lazy folder reports the node without
 * loading anything. A node report describes what slothlet already knows; resolving the path reads no member of the
 * live api, so a lazy folder nothing has loaded stays unmaterialized and `base/nested.mjs` is never imported. Passing
 * the node itself is unaffected, and a path on a loaded (eager) tree still reports the node it reaches.
 *
 * @description
 * Fixture `api_tests/api_test_symbol_unloaded`: `base/nested.mjs` and `base/ns/{alpha,beta}.mjs`. In lazy mode nothing
 * has loaded, so the lazy rows read the tree's structure without importing a file: `node("base.nested")` reports the
 * unmaterialized node with `loading: false`, twice, and the report of `base.ns` is the unmaterialized folder. The
 * eager rows pin that a dotted path still resolves once the tree is loaded, and the node-itself form is unaffected in
 * both modes.
 *
 * @module tests/vitests/suites/metadata/node-report-no-load
 */
import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_symbol_unloaded");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));
const lazyMatrix = matrix.filter((entry) => entry.mode === "lazy");

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});

describe.each(matrix)("node() on a dotted path resolves on a loaded tree ($mode/$runtime)", ({ mode, runtime }) => {
	/**
	 * An instance.
	 * @returns {Promise<object>} The api.
	 */
	const load = () => slothlet({ base: BASE, mode, runtime, silent: true });

	it("a dotted path still resolves once the tree is loaded", async () => {
		api = await load();
		await api.base.nested;
		const report = api.slothlet.node("base.nested");
		expect(report).toBeDefined();
		expect(report.path).toEqual(["base", "nested"]);
		expect(report.materialized).toBe(true);
	});

	it("passing the node itself is unaffected", async () => {
		api = await load();
		const node = await api.base.nested;
		const report = api.slothlet.node(node);
		expect(report).toBeDefined();
		expect(report.materialized).toBe(true);
	});
});

describe.each(lazyMatrix)("node() on a dotted path through an unloaded lazy folder ($mode/$runtime)", ({ mode, runtime }) => {
	/**
	 * An instance that has loaded nothing itself.
	 * @returns {Promise<object>} The api.
	 */
	const load = () => slothlet({ base: BASE, mode, runtime, silent: true });

	it("reports the unmaterialized node at the file path, and imports nothing", async () => {
		api = await load();
		const first = api.slothlet.node("base.nested");
		expect(first).toBeDefined();
		expect(first.path).toEqual(["base", "nested"]);
		expect(first.loading).toBe(false);
		expect(first.materialized).toBe(false);
		// Nothing was imported by the report: the node is exactly as unmaterialized as it was.
		const second = api.slothlet.node("base.nested");
		expect(second.materialized).toBe(false);
		expect(second.loading).toBe(false);
	});

	it("reports the unmaterialized folder at the folder path, and imports nothing", async () => {
		api = await load();
		const report = api.slothlet.node("base.ns");
		expect(report).toBeDefined();
		expect(report.path).toEqual(["base", "ns"]);
		expect(report.loading).toBe(false);
		expect(report.materialized).toBe(false);
	});
});
