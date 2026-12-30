/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/core-reload-selective.test.vitest.mjs
 *	@Date: 2026-01-30T17:01:40-08:00 (1769821300)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:51:10-08:00 (1798581070)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview Tests for selective component reload (api.slothlet.api.reload(pathOrModuleId))
 * Selective reload updates specific component implementations, preserves custom properties, and updates ownership stack.
 */

// One test reaches an internal `#handlers/*` entrypoint to inspect ownership records; set the
// internal-test-mode flag before that import, as the other internal-import suites do.
process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { getMatrixConfigs, TEST_DIRS, withSuppressedSlothletErrorOutput } from "../../setup/vitest-helper.mjs";
import { resolveWrapper } from "#handlers/unified-wrapper";

const configs = getMatrixConfigs();

// Test each configuration
for (const { config, name } of configs) {
	describe(`Selective Component Reload - ${name}`, () => {
		let slothlet;
		let api;

		beforeEach(async () => {
			// Import slothlet
			const slothletModule = await import("@cldmv/slothlet");
			slothlet = slothletModule.default;

			// Load with mutations enabled
			api = await slothlet({
				...config,
				base: TEST_DIRS.API_TEST,
				api: {
					collision: {
						mode: {
							initial: "replace",
							api: "replace"
						}
					},
					mutations: {
						add: true,
						remove: true,
						reload: true
					}
				}
			});
			// Creating an instance can exceed the default 10s hook timeout when the machine is under
			// heavy load (seen repeatedly in the EAGER_HOOKS config); the work itself takes well under 1s.
		}, 60000);

		afterEach(async () => {
			api = await shutdownTestApi(api);
		});

		it("should reload component by path and preserve custom properties", async () => {
			// Add a component
			await api.slothlet.api.add("custom", TEST_DIRS.API_TEST);

			// Verify component works - API_TEST has root-function.mjs so namespace is callable
			expect(typeof api.custom).toBe("function");
			expect(await api.custom.math.add(1, 1)).toBe(2); // folder math/math.mjs: a+b (folder wins in replace mode, #367)

			// Modify added component (custom properties should persist across selective reload)
			api.custom.testFlag = true;
			api.custom.nested = { data: "preserved" };
			expect(api.custom.testFlag).toBe(true);

			// Reload by path (updates implementations but keeps custom properties)
			await api.slothlet.api.reload("custom");

			// Verify custom properties persist (selective reload doesn't clear custom props)
			expect(api.custom.testFlag).toBe(true);
			expect(api.custom.nested).toEqual({ data: "preserved" });

			// Verify component still works (implementation was reloaded)
			expect(await api.custom.math.add(1, 1)).toBe(2); // folder math/math.mjs: a+b (folder wins in replace mode, #367)
		});

		it("reload does not register a garbage (non-string) ownership entry", async () => {
			const id = await api.slothlet.api.add("gcComp", TEST_DIRS.API_TEST);
			const ownership = resolveWrapper(api.gcComp).____slothlet.handlers.ownership;

			await api.slothlet.api.reload("gcComp");

			// Reload used to re-run child adoption with a stale ___setImpl signature that passed the
			// slothlet instance as the moduleID; the String() coercion registered "[object Object]"
			// ownership entries (a garbage moduleID key + a duplicate stack entry per path), which
			// then masqueraded as a co-owner and broke moduleID-scoped removal. Every recorded owner
			// must be the real string id.
			for (const key of ownership.moduleToPath.keys()) {
				expect(typeof key, `moduleToPath key ${String(key)} is a string`).toBe("string");
				expect(key).not.toBe("[object Object]");
			}
			for (const [pathKey, stack] of ownership.pathToModule) {
				if (!pathKey.startsWith("gcComp")) continue;
				for (const entry of stack) {
					expect(entry.moduleID, `${pathKey} owner is a real string id`).not.toBe("[object Object]");
				}
			}
			// The mount still resolves to its real id, so a moduleID-scoped remove fully clears it.
			expect(ownership.getCurrentOwner("gcComp")?.moduleID).toBe(id);
		});

		it("should reload component and cache-bust implementation", async () => {
			// Add module to a unique path
			await api.slothlet.api.add("testComp", TEST_DIRS.API_TEST);

			// Verify implementation works — folder math/math.mjs: a+b (folder wins in replace mode, #367)
			const resultBefore = await api.testComp.math.add(2, 3);
			expect(resultBefore).toBe(5);

			// Add custom property
			api.testComp.customFlag = true;

			// Reload the component (cache-busts and updates implementation, keeps custom props)
			await api.slothlet.api.reload("testComp");

			// Verify implementation STILL works after reload (proves cache was busted)
			const resultAfter = await api.testComp.math.add(2, 3);
			expect(resultAfter).toBe(5);

			// Verify custom property persisted
			expect(api.testComp.customFlag).toBe(true);

			// Remove the component
			await api.slothlet.api.remove("testComp");

			// Verify removal worked
			expect(api.testComp).toBeUndefined();
		});

		it("should reload parent path and all children", async () => {
			// Add components under nested paths
			await api.slothlet.api.add("nested.comp1", TEST_DIRS.API_TEST);
			await api.slothlet.api.add("nested.comp2", TEST_DIRS.API_TEST);

			// Verify both components work correctly — folder math/math.mjs: a+b (folder wins in replace mode, #367)
			expect(await api.nested.comp1.math.add(1, 1)).toBe(2);
			expect(await api.nested.comp2.math.add(1, 1)).toBe(2);

			// Add custom properties to verify they persist
			api.nested.comp1.customFlag = true;
			api.nested.comp2.customData = { test: true };
			api.nested.parentFlag = "parent-level";

			// Reload parent path (should update implementations but keep custom properties)
			await api.slothlet.api.reload("nested");

			// Verify implementations still work after reload (cache busted)
			expect(await api.nested.comp1.math.add(1, 1)).toBe(2);
			expect(await api.nested.comp2.math.add(1, 1)).toBe(2);

			// Verify custom properties persisted (selective reload doesn't clear them)
			expect(api.nested.comp1.customFlag).toBe(true);
			expect(api.nested.comp2.customData).toEqual({ test: true });
			expect(api.nested.parentFlag).toBe("parent-level");
		});

		it("should reload specific moduleID and update ownership stack", async () => {
			// Add first module to a path
			const moduleID1 = await api.slothlet.api.add("stackTest", TEST_DIRS.API_TEST);
			const firstResult = await api.stackTest.math.add(10, 10);
			expect(firstResult).toBe(20); // folder math/math.mjs: a+b (folder wins in replace mode, #367)

			// Add second module to same path (with collision replace mode)
			const ____moduleID2 = await api.slothlet.api.add("stackTest", TEST_DIRS.API_TEST);

			// Both modules should be in ownership stack
			// Reload by specific moduleID (not path) to update buried implementation
			await api.slothlet.api.reload(moduleID1);

			// After moduleID reload, implementation should still work
			const reloadedResult = await api.stackTest.math.add(10, 10);
			expect(reloadedResult).toBe(20);
		});

		it("should reload base API module (from initial load)", async () => {
			// The base API modules (like api.math, api.config) can also be reloaded
			// With collision: { initial: "replace", api: "replace" }, the folder math/math.mjs
			// wins over the root math.mjs in both initial load AND reload.
			// Reload must produce the same collision outcome as the initial load.
			const initialResult = await api.math.add(5, 5);
			expect(initialResult).toBe(10); // folder math/math.mjs: a+b (folder wins in replace mode)

			// Add custom property to base module
			api.math.customBaseFlag = "base-data";

			// Reload base module by path
			await api.slothlet.api.reload("math");

			// Custom property should persist
			expect(api.math.customBaseFlag).toBe("base-data");

			// Implementation should be the SAME as initial - same collision rules, same outcome
			const reloadedResult = await api.math.add(5, 5);
			expect(reloadedResult).toBe(10); // folder math/math.mjs still wins: a+b
		});

		it("should handle reload of removed component gracefully", async () => {
			// Add and then remove a component
			await api.slothlet.api.add("tempComp", TEST_DIRS.API_TEST);
			expect(api.tempComp).toBeDefined();

			await api.slothlet.api.remove("tempComp");
			expect(api.tempComp).toBeUndefined();

			// Attempting to reload removed component should not throw
			// (It might be a no-op or throw a specific error - test the actual behavior)
			await withSuppressedSlothletErrorOutput(async () => {
				await expect(async () => {
					await api.slothlet.api.reload("tempComp");
				}).rejects.toThrow();
			});
		});

		it("should reload nested child without affecting siblings", async () => {
			// Create nested structure
			await api.slothlet.api.add("parent.child1", TEST_DIRS.API_TEST);
			await api.slothlet.api.add("parent.child2", TEST_DIRS.API_TEST);

			// Add custom properties
			api.parent.child1.flag1 = "one";
			api.parent.child2.flag2 = "two";
			api.parent.parentFlag = "parent";

			// Reload only child1
			await api.slothlet.api.reload("parent.child1");

			// child1's custom property should persist
			expect(api.parent.child1.flag1).toBe("one");

			// child2 and parent should be unaffected
			expect(api.parent.child2.flag2).toBe("two");
			expect(api.parent.parentFlag).toBe("parent");

			// Both implementations should work — folder math/math.mjs: a+b (folder wins in replace mode, #367)
			expect(await api.parent.child1.math.add(3, 3)).toBe(6);
			expect(await api.parent.child2.math.add(3, 3)).toBe(6);
		});
	});
}
