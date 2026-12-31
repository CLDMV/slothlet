/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/stringify-shows-module-value.test.vitest.mjs
 *	@Date: 2026-12-30T18:01:16-08:00 (1798682476)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-30T18:21:06-08:00 (1798683666)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview JSON.stringify answers what the node answers, brought up to date with its module's object (#2361).
 *
 * @description
 * Fixtures `api_test_2361_two_paths` and `api_test_2361_self_replace`:
 * ```
 * data.mjs (two paths)   shared = { k: 1 }, pair = { a: shared, b: shared }
 * data.mjs (self replace) acc = { rep: { a: 1 } }, change() sets acc.rep = { a: 9 }
 * ```
 * A write through one path of an object exported at two paths, and a member a module replaces on its own export,
 * left JSON.stringify answering the value the node held when it was built: the serializer walked the node's state
 * without bringing it up to date with its module's object first, which a read, a listing, a spread, entries and
 * descriptors all do. The serializer follows the module object the same way, so stringify answers what the node
 * answers.
 *
 * @module tests/vitests/suites/core/stringify-shows-module-value
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, materialize } from "../../setup/vitest-helper.mjs";

const TWO_PATHS = new URL("../../../../api_tests/api_test_2361_two_paths/api", import.meta.url).pathname;
const SELF_REPLACE = new URL("../../../../api_tests/api_test_2361_self_replace/api", import.meta.url).pathname;

describe.each(getMatrixConfigs({}))("JSON.stringify follows the module's object (#2361) > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("a write through one path of an object exported at two paths shows in the other path", async () => {
		api = await slothlet({ ...config, base: TWO_PATHS, silent: true });
		await materialize(api, "data.pair");
		api.data.pair.a.k = 5;
		expect(JSON.stringify(api.data.pair)).toBe(`{"a":{"k":5},"b":{"k":5}}`);
	});

	it("a member a module replaces on its own export shows without a read first", async () => {
		api = await slothlet({ ...config, base: SELF_REPLACE, silent: true });
		await materialize(api, "data.acc");
		await api.data.change();
		expect(JSON.stringify(api.data.acc)).toBe(`{"rep":{"a":9}}`);
	});

	it("a read still brings the value in, and the listing readers agree with stringify", async () => {
		api = await slothlet({ ...config, base: SELF_REPLACE, silent: true });
		await materialize(api, "data.acc");
		await api.data.change();
		expect(api.data.acc.rep.a).toBe(9);
		expect(JSON.stringify(api.data.acc)).toBe(`{"rep":{"a":9}}`);
		expect(Object.keys(api.data.acc.rep)).toEqual(["a"]);
		expect({ ...api.data.acc.rep }).toEqual({ a: 9 });
	});
});
