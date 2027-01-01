/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-remove-unread-member.test.vitest.mjs
 *	@Date: 2026-11-30T07:21:22-08:00 (1796052082)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:44:59-08:00 (1798825499)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview remove(path) of a member of a folder nothing has read yet (#1101).
 * @description
 * In lazy mode, `api.slothlet.api.remove("pair.x")` before anything has read `api.pair` removes `pair.x` and answers
 * `true`, as in eager mode, and as it does once the folder has loaded. Removing a folder's only member removes the
 * folder too.
 * @module tests/vitests/suites/lazy/lazy-remove-unread-member
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const API = resolve("api_tests/api_test_lazy_remove_unread/api");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

let api;
afterEach(async () => {
	api = await shutdownTestApi(api);
});

describe.each(matrix)("remove() of an unread folder's member ($mode, $runtime)", ({ mode, runtime }) => {
	it("removes one of two members and keeps the other", async () => {
		api = await slothlet({ base: API, mode, runtime, silent: true });
		expect(await api.slothlet.api.remove("pair.x")).toBe(true);
		await api.pair;
		expect(api.pair.x).toBe(undefined);
		expect(api.pair.y).toEqual({ v: "y" });
	});

	it("removes a folder's only member, and the folder with it", async () => {
		api = await slothlet({ base: API, mode, runtime, silent: true });
		expect(await api.slothlet.api.remove("obj.a")).toBe(true);
		expect(api.obj).toBe(undefined);
		expect(api.root).toBe(1);
	});
});
