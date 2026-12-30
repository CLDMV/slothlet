/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api/api-matrix.test.vitest.mjs
 *	@Date: 2026-12-29T01:52:41-08:00 (1798537961)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T01:52:41-08:00 (1798537961)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The api surface's whole-suite rows (the shared fixture's every section, plus the additional
 * functions), once per config of the mode/axis matrix: basic (no hooks, async), hooks (hooks on, async), hot
 * (no hooks) and live (live runtime), eager and lazy. One suite instead of the eight whole-file clones it
 * consolidates (the eager/ and lazy/ `api-<mode>-<axis>` files, whose bodies were identical but for the config
 * line and the describe title, and had already drifted in `isLazy` and in the describe-function row's await).
 * @module tests/vitests/suites/api/api-matrix
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { callNestedFunction, testConfig, getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { mockMd5 } from "../../setup/mock-md5.mjs";

// The axis each whole-file clone ran: the same rows, so the groups flatten into one describe.each over every
// config of all eight.
const GROUPS = [
	["eager", "basic", { mode: "eager", hook: { enabled: false }, runtime: "async" }],
	["eager", "hooks", { mode: "eager", hook: { enabled: true }, runtime: "async" }],
	["eager", "hot", { mode: "eager", hook: { enabled: false } }],
	["eager", "live", { mode: "eager", runtime: "live" }],
	["lazy", "basic", { mode: "lazy", hook: { enabled: false }, runtime: "async" }],
	["lazy", "hooks", { mode: "lazy", hook: { enabled: true }, runtime: "async" }],
	["lazy", "hot", { mode: "lazy", hook: { enabled: false } }],
	["lazy", "live", { mode: "lazy", runtime: "live" }]
].flatMap(([mode, axis, requirements]) => getMatrixConfigs(requirements).map((entry) => ({ ...entry, axis, mode })));

const { apiTests } = testConfig.testConfig;

describe.each(GROUPS)("API ($mode-$axis) > Config: $name", ({ config }) => {
	let api;
	const isLazy = config.mode === "lazy";

	beforeEach(async () => {
		api = await slothlet({
			...config,
			base: TEST_DIRS.API_TEST,
			reference: { md5: mockMd5 },
			diagnostics: true,
			api: { collision: { mode: { initial: "replace", api: "replace" } } }
		});
	});

	afterEach(async () => {
		if (api && typeof api.shutdown === "function") {
			await api.shutdown();
		}
		api = null;
	});

	apiTests.forEach((section) => {
		describe(section.section, () => {
			section.calls.forEach((call) => {
				it(call.label, async () => {
					const shouldAwait = isLazy || call.async;
					const result = await callNestedFunction(api, call.path, call.args, shouldAwait);

					if (!shouldAwait && call.async && typeof result?.then === "function") {
						const resolvedResult = await result;
						expect(resolvedResult).toBe(call.expected);
					} else {
						expect(result).toBe(call.expected);
					}
				});
			});
		});
	});

	describe("Additional functions", () => {
		it("md5 reference function", () => {
			expect(typeof api.md5).toBe("function");
			const result = api.md5("test");
			expect(result).toBe("mock-md5-hash-4");
		});

		it("describe function (v3: requires diagnostics)", async () => {
			// In v3, describe is at api.slothlet.diag.describe() and requires diagnostics:true
			expect(typeof api.slothlet.diag.describe).toBe("function");
			const keys = await api.slothlet.diag.describe();
			expect(Array.isArray(keys)).toBe(true);
		});

		it("shutdown function", () => {
			expect(typeof api.shutdown).toBe("function");
		});
	});
});
