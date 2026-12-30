/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-write-before-load.test.vitest.mjs
 *	@Date: 2026-11-30T07:33:44-08:00 (1796052824)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:51:38-08:00 (1798581098)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A write over an unloaded lazy node's exported member survives the load (#705).
 * @description
 * Writing over one of a node's exported members before the node has loaded keeps the written value once it loads, as
 * the same write after the load does, and as eager mode keeps it. The node's other exports load as usual.
 * @module tests/vitests/suites/lazy/lazy-write-before-load
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const API = resolve("api_tests/api_test_lazy_write_before_load/api");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

let api;
afterEach(async () => {
	api = await shutdownTestApi(api);
});

describe.each(matrix)("writing over an exported member before the node loads ($mode, $runtime)", ({ mode, runtime }) => {
	it.each([5, "text", null])("the written %s survives the load", async (written) => {
		api = await slothlet({ base: API, mode, runtime, silent: true });
		await api.holder.deep;
		api.holder.deep.inner.leaf = written;
		await api.holder.deep.inner;
		expect(api.holder.deep.inner.leaf).toBe(written);
		expect(api.holder.deep.inner.other).toBe("kept");
	});
});
