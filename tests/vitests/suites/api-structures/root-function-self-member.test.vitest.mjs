/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-structures/root-function-self-member.test.vitest.mjs
 *	@Date: 2026-11-30T08:10:12-08:00 (1796055012)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:50:28-08:00 (1798581028)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A root function that holds itself as a member is the api, read through that member (#1060).
 * @description
 * `tool.me = tool` on a root file's default-exported function: `api.me` is `api`, as `tool.me` is `tool`, and calling it
 * calls the root, and `util.inspect` shows it as circular rather than recursing. The same shape one level down already
 * answers this way.
 * @module tests/vitests/suites/api-structures/root-function-self-member
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import util from "node:util";
import slothlet from "@cldmv/slothlet";

const API = resolve("api_tests/api_test_root_self_member/api");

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

describe.each(matrix)("a root function's member that is itself ($mode, $runtime, $name)", ({ mode, runtime, permissions }) => {
	it("api.me is api, and calls the root", async () => {
		api = await slothlet({ base: API, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
		expect(api.me).toBe(api);
		expect(api.me.me).toBe(api);
		expect(await api.me()).toBe(1);
		expect(api.other.v).toBe(1);
	});

	it("util.inspect shows the member as circular, as on the plain function", async () => {
		api = await slothlet({ base: API, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
		expect(util.inspect(api, { depth: 0 })).toMatch(/\bme: \[Circular \*1\]/);
	});
});
