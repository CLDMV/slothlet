/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-view-array.test.vitest.mjs
 *	@Date: 2026-11-30T09:31:29-08:00 (1796059889)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:51:06-08:00 (1798581066)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview An array held on a class's prototype is an array in a run (#1112).
 * @description
 * A run reads a class's prototype through a view of its own. An array the prototype holds reads in the run as it does
 * outside: `Array.isArray` is true, and its length, elements, JSON and keys are the array's, before and after the run
 * mounts a module.
 * @module tests/vitests/suites/context/run-view-array
 */

import { describe, it, expect, afterEach } from "vitest";
import { join, resolve } from "node:path";
import { makeMounter } from "../../setup/api-instance.mjs";

const ROOT = resolve("api_tests/api_test_run_prototype");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

let api;
afterEach(async () => {
	api = await shutdownTestApi(api);
});

const mount = makeMounter(ROOT);

describe.each(matrix)("an array on a class prototype in a run ($mode, $runtime)", ({ mode, runtime }) => {
	it("reads as the array does", async () => {
		api = await mount({ mode, runtime });
		const plain = ["basic"];
		expect(await api.probe.arrayReads()).toEqual({
			isArray: Array.isArray(plain),
			length: plain.length,
			items: [...plain],
			json: JSON.stringify(plain),
			keys: Object.keys(plain)
		});
	});

	it("is an array before and after the run mounts a module", async () => {
		api = await mount({ mode, runtime });
		expect(await api.probe.arrayInRun(join(ROOT, "extra"))).toEqual({ before: true, after: true });
	});
});
