/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/hooks/hooks-after-chaining.test.vitest.mjs
 *	@Date: 2026-01-12T23:44:38-08:00 (1768290278)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:51:30-08:00 (1798581090)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview Vitest tests for after hook chaining scenarios.
 * @module tests/vitests/processed/hooks/hooks-after-chaining.test.vitest
 *
 * @description
 * Tests for after hooks chaining result transformations:
 * - Primitive result transformations
 * - Object result transformations
 * - Sequential hook execution
 */

import { describe, test, expect, beforeEach, afterEach } from "vitest";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

describe.each(getMatrixConfigs({ hook: { enabled: true } }))("Hooks After Chaining > Config: '$name'", ({ config }) => {
	let slothlet;
	let api;

	beforeEach(async () => {
		const slothletModule = await import("@cldmv/slothlet");
		slothlet = slothletModule.default;

		api = await slothlet({
			...config,
			base: TEST_DIRS.API_TEST,
			api: {
				collision: {
					mode: { initial: "replace", api: "replace" }
				}
			}
			// Use folder version, ignore file collisions
		});
	});

	afterEach(async () => {
		api = await shutdownTestApi(api);
		slothlet = null;
	});

	test("should chain multiple after hooks for result transformations (primitives)", async () => {
		const transformations = [];

		api.slothlet.hook.on(
			"math.add:after",
			({ result }) => {
				transformations.push("hook1");
				return result * 2;
			},
			{ id: "hook1-double", priority: 300 }
		);

		api.slothlet.hook.on(
			"math.add:after",
			({ result }) => {
				transformations.push("hook2");
				return result + 10;
			},
			{ id: "hook2-add10", priority: 200 }
		);

		api.slothlet.hook.on(
			"math.add:after",
			({ result }) => {
				transformations.push("hook3");
				return -result;
			},
			{ id: "hook3-negate", priority: 100 }
		);

		const result = await api.math.add(2, 3);

		expect(transformations).toHaveLength(3);
		expect(transformations[0]).toBe("hook1");
		expect(transformations[1]).toBe("hook2");
		expect(transformations[2]).toBe("hook3");
		expect(result).toBe(-20);
	});

	test("should chain multiple after hooks for result transformations (objects)", async () => {
		api.slothlet.hook.on("math.add:after", ({ result }) => ({ value: result }), { id: "wrap-result", priority: 300 });

		api.slothlet.hook.on("math.add:after", ({ result }) => ({ ...result, meta: "processed" }), { id: "add-metadata", priority: 200 });

		api.slothlet.hook.on("math.add:after", ({ result }) => ({ ...result, timestamp: Date.now() }), { id: "add-timestamp", priority: 100 });

		const result = await api.math.add(2, 3);

		expect(result.value).toBe(5);
		expect(result.meta).toBe("processed");
		expect(typeof result.timestamp).toBe("number");
	});

	test("should transform result through 5 hooks in sequence", async () => {
		for (let i = 0; i < 5; i++) {
			api.slothlet.hook.on("math.add:after", ({ result }) => result * 2, {
				id: `transform-hook-${i}`,
				priority: 500 - i * 100
			});
		}

		const result = await api.math.add(2, 3);
		expect(result).toBe(160);
	});

	test("should modify result from an async function via after hook (covers afterResult.modified true branch)", async () => {
		// task.autoIP is an async function; its after hook must explicitly return a new value
		// so that afterResult.modified=true in the promise resolution handler.
		api.slothlet.hook.on("task.autoIP:after", () => "modified-by-after-hook", { id: "async-result-modifier" });

		const result = await api.task.autoIP();
		expect(result).toBe("modified-by-after-hook");
	});
});
