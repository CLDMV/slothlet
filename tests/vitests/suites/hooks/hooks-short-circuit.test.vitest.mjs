/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/hooks/hooks-short-circuit.test.vitest.mjs
 *	@Date: 2026-01-12T23:44:38-08:00 (1768290278)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:51:31-08:00 (1798581091)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview Vitest tests for hook short-circuit scenarios.
 * @module tests/vitests/processed/hooks/hooks-short-circuit.test.vitest
 *
 * @description
 * Tests for before hook short-circuit behavior with different value types:
 * - Number, string, object, null, 0, false
 * - Always hook execution after short-circuit
 */

import { describe, test, expect, beforeEach, afterEach } from "vitest";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

describe.each(getMatrixConfigs({ hook: { enabled: true } }))("Hooks Short Circuit > Config: '$name'", ({ config }) => {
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

	test("should support before hook short-circuit with number", async () => {
		let functionCalled = false;
		let shortCircuitExecuted = false;

		api.slothlet.hook.on(
			"math.add:after",
			() => {
				functionCalled = true;
			},
			{ id: "detect-call" }
		);

		api.slothlet.hook.on(
			"math.add:before",
			() => {
				shortCircuitExecuted = true;
				return 42;
			},
			{ id: "short-circuit", priority: 200 }
		);

		const result = await api.math.add(2, 3);

		expect(shortCircuitExecuted).toBe(true);
		expect(functionCalled).toBe(false);
		expect(result).toBe(42);
	});

	test("should support before hook short-circuit with object", async () => {
		const shortCircuitValue = { data: "bypassed", computed: true };

		api.slothlet.hook.on("math.add:before", () => shortCircuitValue, { id: "short-circuit-obj", priority: 200 });

		const result = await api.math.add(2, 3);
		expect(result).toEqual(shortCircuitValue);
	});

	test("should support before hook short-circuit with string", async () => {
		api.slothlet.hook.on("math.add:before", () => "intercepted", { id: "short-circuit-string", priority: 200 });

		const result = await api.math.add(2, 3);
		expect(result).toBe("intercepted");
	});

	test("should support before hook short-circuit with null", async () => {
		api.slothlet.hook.on("math.add:before", () => null, { id: "short-circuit-null", priority: 200 });

		const result = await api.math.add(2, 3);
		expect(result).toBeNull();
	});

	test("should support before hook short-circuit with 0", async () => {
		api.slothlet.hook.on("math.add:before", () => 0, { id: "short-circuit-zero", priority: 200 });

		const result = await api.math.add(2, 3);
		expect(result).toBe(0);
	});

	test("should support before hook short-circuit with false", async () => {
		api.slothlet.hook.on("math.add:before", () => false, { id: "short-circuit-false", priority: 200 });

		const result = await api.math.add(2, 3);
		expect(result).toBe(false);
	});

	test("should execute always hooks after short-circuit", async () => {
		let alwaysExecuted = false;

		api.slothlet.hook.on("math.add:before", () => 99, { id: "short-circuit", priority: 200 });

		api.slothlet.hook.on(
			"math.add:always",
			({ result }) => {
				alwaysExecuted = true;
				expect(result).toBe(99);
			},
			{ id: "always-hook" }
		);

		await api.math.add(2, 3);
		expect(alwaysExecuted).toBe(true);
	});

	test("should execute always hooks after normal completion", async () => {
		let alwaysExecuted = false;

		api.slothlet.hook.on(
			"math.add:always",
			({ result }) => {
				alwaysExecuted = true;
				expect(result).toBe(5);
			},
			{ id: "always-hook" }
		);

		await api.math.add(2, 3);
		expect(alwaysExecuted).toBe(true);
	});

	test("should not allow always hooks to modify result", async () => {
		api.slothlet.hook.on(
			"math.add:always",
			() => {
				return 999;
			},
			{ id: "always-attempt-modify" }
		);

		const result = await api.math.add(2, 3);
		expect(result).toBe(5);
	});
});
