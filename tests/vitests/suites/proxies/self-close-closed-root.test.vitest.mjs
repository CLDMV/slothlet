/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/self-close-closed-root.test.vitest.mjs
 *	@Date: 2026-11-30T06:49:29-08:00 (1796050169)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:47:04-08:00 (1798825624)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A module closing `self` once the host has closed the api root (#828).
 * @description
 * Once the host has closed the api root with `Object.preventExtensions`, `Object.seal` or `Object.freeze`, the same call
 * from a module on its `self` is what it is on any object already closed that way: it hands `self` back and changes
 * nothing, as the same call on `api` does.
 * @module tests/vitests/suites/proxies/self-close-closed-root
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const API = resolve("api_tests/api_test_close_self/api");

const matrix = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		[
			{ name: "permissions off", permissions: null },
			{ name: "permissions on", permissions: { policy: "allow" } }
		].map((entry) => ({ mode, runtime, ...entry }))
	)
);

let api;
afterEach(async () => {
	api = await shutdownTestApi(api);
});

describe.each(matrix)("closing self on a closed root ($mode, $runtime, $name)", ({ mode, runtime, permissions }) => {
	it.each(["preventExtensions", "seal", "freeze"])("Object.%s(self) after the host did the same to api", async (method) => {
		api = await slothlet({
			api: { mutations: { freeze: true } },
			base: API,
			mode,
			runtime,
			silent: true,
			...(permissions ? { permissions } : {})
		});
		await api.closer;
		expect(Object[method](api)).toBe(api);
		const before = await api.closer.state();
		expect(await api.closer.close(method)).toEqual({ same: true });
		expect(Object[method](api)).toBe(api);
		expect(await api.closer.state()).toEqual(before);
	});
});
