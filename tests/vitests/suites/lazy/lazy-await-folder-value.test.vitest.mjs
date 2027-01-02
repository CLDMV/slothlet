/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-await-folder-value.test.vitest.mjs
 *	@Date: 2026-11-30T06:52:07-08:00 (1796050327)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:44:55-08:00 (1798825495)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Awaiting a self-named folder whose file default-exports a primitive, null or undefined (#1059, #798),
 * including a reference kept before the folder loads and awaited once it has (#1247).
 * @description
 * `await api.x` on a folder `x/x.mjs` whose default export is `null`, `undefined` or a number resolves to that value, as
 * `await` of the value does, before the node has loaded as after, in lazy mode as in eager. Every later read gives the
 * same value. A reference kept before the folder loads awaits the value too, once it has loaded — as eager does, where
 * the reference is the value from the start.
 * @module tests/vitests/suites/lazy/lazy-await-folder-value
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const API = resolve("api_tests/api_test_lazy_await_value/api");

const matrix = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		[
			{ name: "permissions off", permissions: null },
			{ name: "permissions on", permissions: { policy: "allow" } }
		].map((entry) => ({ mode, runtime, ...entry }))
	)
);

const VALUES = [
	{ key: "nothing", value: null },
	{ key: "missing", value: undefined },
	{ key: "count", value: 7 }
];

let api;
afterEach(async () => {
	api = await shutdownTestApi(api);
});

describe.each(matrix)("awaiting a folder that holds a value ($mode, $runtime, $name)", ({ mode, runtime, permissions }) => {
	it.each(VALUES)("await api.$key resolves the value, the first time and after", async ({ key, value }) => {
		api = await slothlet({ base: API, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
		const first = await api[key];
		expect(first).toBe(await value);
		expect(api[key]).toBe(value);
		expect(await api[key]).toBe(value);
	});
});

describe.each(matrix)("a kept reference to a folder that holds a value ($mode, $runtime, $name)", ({ mode, runtime, permissions }) => {
	it.each(VALUES)("awaits the value once the folder has loaded, as eager does (#1247)", async ({ key, value }) => {
		api = await slothlet({ base: API, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
		// The reference is kept before the folder loads; the load happens through the first await.
		const kept = api[key];
		expect(await api[key]).toBe(await value);
		expect(await kept).toBe(await value);
	});
});
