/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/data-default-named-functions.test.vitest.mjs
 *	@Date: 2026-11-30T07:05:32-08:00 (1796051132)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:47:01-08:00 (1798825621)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A named function exported beside a built-in data default is an api node, as beside a plain object (#980).
 * @description
 * A file whose default export is a `Map` and which also exports a function hands that function out as a node: hooks on
 * its path run, as they do for the same function beside a plain-object default. The `Map`'s own methods stay the
 * language's (read through the node), and both reach the same map.
 * @module tests/vitests/suites/proxies/data-default-named-functions
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";

const API = resolve("api_tests/api_test_data_default_named/api");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

let api;
afterEach(async () => {
	api = await shutdownTestApi(api);
});

describe.each(matrix)("named functions beside a data default ($mode, $runtime)", ({ mode, runtime }) => {
	it.each(["dmap", "pobj"])("%s.fill is a node, and a hook on its path runs", async (key) => {
		api = await slothlet({ base: API, mode, runtime, silent: true, hook: true });
		await api[key];
		const seen = [];
		api.slothlet.hook.on(`${key}.fill:before`, ({ path }) => {
			seen.push(path);
		});
		expect(resolveWrapper(api[key].fill)).not.toBe(null);
		await api[key].fill("a", 1);
		expect(seen).toEqual([`${key}.fill`]);
	});

	it("the Map's own methods are the language's and reach the same map", async () => {
		api = await slothlet({ base: API, mode, runtime, silent: true });
		await api.dmap;
		expect(await api.dmap.fill("a", 1)).toBe(1);
		expect(api.dmap.get("a")).toBe(1);
		expect(api.dmap.size).toBe(1);
	});
});
