/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/metadata/node-report-deep-path-no-load.test.vitest.mjs
 *	@Date: 2026-12-18T22:52:59+00:00 (1797634379)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T22:53:17+00:00 (1797634397)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1533 — `slothlet.node()` on a dotted path of three or more segments through an unloaded lazy folder
 * reports the node without loading anything. The walk reads the third and fourth segment through the waiting proxy an
 * unmaterialized parent's get trap hands back, and that proxy's read trigger started the parent's load before the
 * report walk was guarded there: `node("base.ns.alpha")` reported `loading: true` and materialized `base` on a tree
 * nothing had loaded. A node report describes what slothlet already knows, so the whole walk — however deep — imports
 * nothing, and a real access afterwards still loads.
 *
 * @description
 * Fixture `api_tests/api_test_symbol_unloaded`: `base/nested.mjs` (which exports `log` and a `conn` Proxy) and
 * `base/ns/{alpha,beta}.mjs`. In lazy mode nothing has loaded, so every report row reads the tree's structure without
 * importing a file: 3-segment paths (an existing callable leaf, an existing data leaf, a missing leaf) and 4-segment
 * paths (data and missing leaves, reached through the waiting proxies for the `conn` path and past a callable leaf)
 * all report
 * `loading: false` and `materialized: false`, twice, with `base` itself left unmaterialized. A real access afterwards
 * still loads: the awaited call returns the leaf's value and the report then shows the node materialized.
 *
 * @module tests/vitests/suites/metadata/node-report-deep-path-no-load
 */
import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_symbol_unloaded");

const lazyMatrix = ["async", "live"].map((runtime) => ({ mode: "lazy", runtime }));

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});

describe.each(lazyMatrix)("node() on a deep dotted path through an unloaded lazy folder ($mode/$runtime)", ({ mode, runtime }) => {
	/**
	 * An instance that has loaded nothing itself.
	 * @returns {Promise<object>} The api.
	 */
	const load = () => slothlet({ base: BASE, mode, runtime, silent: true });

	it("reports the unmaterialized nodes at 3-segment paths, and imports nothing", async () => {
		api = await load();
		for (const path of ["base.ns.alpha", "base.ns.beta", "base.ns.nope"]) {
			const first = api.slothlet.node(path);
			expect(first).toBeDefined();
			expect(first.path).toEqual(["base", "ns", path.split(".")[2]]);
			expect(first.loading).toBe(false);
			expect(first.materialized).toBe(false);
			// Nothing was imported by the report: the node is exactly as unmaterialized as it was.
			const second = api.slothlet.node(path);
			expect(second.materialized).toBe(false);
			expect(second.loading).toBe(false);
		}
		// The walk read `base` and `ns` to reach the leaves: neither started loading either.
		const base = api.slothlet.node("base");
		expect(base.loading).toBe(false);
		expect(base.materialized).toBe(false);
	});

	it("reports the unmaterialized nodes at 4-segment paths, and imports nothing", async () => {
		api = await load();
		for (const path of ["base.nested.log", "base.nested.conn.mark", "base.nested.conn.nope", "base.ns.alpha.nope"]) {
			const first = api.slothlet.node(path);
			expect(first).toBeDefined();
			expect(first.path).toEqual(path.split("."));
			expect(first.loading).toBe(false);
			expect(first.materialized).toBe(false);
			const second = api.slothlet.node(path);
			expect(second.materialized).toBe(false);
			expect(second.loading).toBe(false);
		}
		const base = api.slothlet.node("base");
		expect(base.loading).toBe(false);
		expect(base.materialized).toBe(false);
	});

	it("a real access afterwards still loads", async () => {
		api = await load();
		const before = api.slothlet.node("base.ns.alpha");
		expect(before.loading).toBe(false);
		expect(before.materialized).toBe(false);
		const alpha = await api.base.ns.alpha();
		expect(alpha).toBe("alpha");
		const after = api.slothlet.node("base.ns.alpha");
		expect(after.loading).toBe(false);
		expect(after.materialized).toBe(true);
	});
});
