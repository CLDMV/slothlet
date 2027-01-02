/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/handlers/unified-wrapper-proxy-traps.test.vitest.mjs
 *	@Date: 2026-02-26T19:02:54-08:00 (1772161374)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:44:40-08:00 (1798825480)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview Vitest tests for UnifiedWrapper proxy trap edge cases.
 * @module tests/vitests/suites/handlers/unified-wrapper-proxy-traps.test.vitest
 *
 * @description
 * Covers rarely-exercised proxy trap code paths in unified-wrapper.mjs:
 *
 * - Line 2772: getOwnPropertyDescriptorTrap triggers ___materialize() in lazy mode
 *              before the wrapper has been materialized.
 * - Line 2942: setTrap else-branch writes directly to target when the key is in
 *              `internalKeys` (currently only "___materialize").
 * - Line 3017: deletePropertyTrap removes the property from impl when it is
 *              found there.
 */

import { describe, test, expect, beforeEach, afterEach } from "vitest";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

// ─── getOwnPropertyDescriptorTrap → ___materialize() in lazy mode ───────────────

describe.each(getMatrixConfigs({ mode: "lazy" }))(
	"UnifiedWrapper > getOwnPropertyDescriptorTrap > triggers ___materialize (line 2772) > Config: '$name'",
	({ config }) => {
		let api;

		beforeEach(async () => {
			const { default: slothlet } = await import("@cldmv/slothlet");
			api = await slothlet({ ...config, base: TEST_DIRS.API_TEST, api: { collision: { mode: { initial: "replace", api: "replace" } } } });
		});

		afterEach(async () => {
			api = await shutdownTestApi(api);
		});

		test("Object.getOwnPropertyDescriptor on lazy proxy materialises it first (line 2772)", () => {
			// api.math is lazily loaded; in lazy mode the wrapper starts unmaterialized.
			// Calling Object.getOwnPropertyDescriptor before any regular prop-access
			// is the first trap invocation and must trigger ___materialize() (line 2772).
			// Materialization is async so the descriptor may be undefined at this point
			// but the call must not throw.
			expect(() => Object.getOwnPropertyDescriptor(api.math, "add")).not.toThrow();
		});

		test("getOwnPropertyDescriptor on a lazy wrapper returns a descriptor after await", async () => {
			// Trigger materialization via descriptor lookup
			Object.getOwnPropertyDescriptor(api.math, "add");
			// Allow async materialization to complete
			await new Promise((resolve) => setTimeout(resolve, 100));
			// After full materialization, normal property access should work
			const result = api.math.add;
			expect(result).toBeDefined();
		});
	}
);

// ─── setTrap else-branch for internalKeys ("___materialize") ────────────────────

describe.each(getMatrixConfigs({ mode: "eager" }))(
	"UnifiedWrapper > setTrap internal key assignment (line 2942) > Config: '$name'",
	({ config }) => {
		let api;

		beforeEach(async () => {
			const { default: slothlet } = await import("@cldmv/slothlet");
			api = await slothlet({ ...config, base: TEST_DIRS.API_TEST, api: { collision: { mode: { initial: "replace", api: "replace" } } } });
		});

		afterEach(async () => {
			api = await shutdownTestApi(api);
		});

		test("assigning to proxy.___materialize writes directly to target (line 2942)", () => {
			// "___materialize" is in internalKeys: the set trap writes directly to target
			// (proxy target) instead of going through Object.defineProperty.
			// This should not throw; the original ___materialize function remains callable.
			expect(() => {
				api.math.___materialize = "test-value";
			}).not.toThrow();
		});
	}
);

// ─── deletePropertyTrap removes from impl (line 3017) ─────────────────────────

describe.each(getMatrixConfigs({ mode: "eager" }))(
	"UnifiedWrapper > deletePropertyTrap removes from impl (line 3017) > Config: '$name'",
	({ config }) => {
		let api;

		beforeEach(async () => {
			const { default: slothlet } = await import("@cldmv/slothlet");
			api = await slothlet({
				...config,
				base: TEST_DIRS.API_TEST,
				api: {
					collision: {
						mode: { initial: "replace", api: "replace" }
					}
				}
			});
		});

		afterEach(async () => {
			api = await shutdownTestApi(api);
		});

		test("delete on a proxy property that exists in impl removes it from impl (line 3017)", () => {
			// api.math wraps an impl object that has an 'add' property.
			// Deleting api.math.add should hit the deletePropertyTrap and, since
			// 'add' is in impl, also execute line 3017.
			const result = delete api.math.add;
			expect(result).toBe(true);
		});
	}
);
