/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/builtins/run-instance-function-keys.test.vitest.mjs
 *	@Date: 2026-12-01T08:12:51-08:00 (1796141571)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:50:44-08:00 (1798581044)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A function passed to a keyed collection's `set`, `has`, `get`, `delete`, `add` or `getOrInsert` is a
 * key or a value, on an instance a run constructs through its view of a class extending `Map`, `Set`, `WeakMap` or
 * `WeakSet`, as in plain JavaScript: it is stored and looked up as the caller passed it. Only the members that call back
 * (`forEach`, `getOrInsertComputed`) run the function, and it is handed the instance as the caller holds it.
 *
 * @description
 * Each step runs through the member path and as a brand call, on a fresh instance, and every answer is compared with
 * the same steps on plain classes (the twin). Module code constructs through `self` and the host through `api`,
 * outside a run and in one (with and without a tree of its own). Eager and lazy, async and live, permissions off and on.
 *
 * Fixture: `api_tests/api_test_brand_function_keys` (`lib/steps.mjs` holds the steps), and
 * `api_test_run_write_copies_extra` as the module a run mounts.
 * @module tests/vitests/suites/builtins/run-instance-function-keys
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeClasses, runSteps } from "../../../../api_tests/api_test_brand_function_keys/lib/steps.mjs";

const BASE = path.resolve("api_tests/api_test_brand_function_keys/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		[
			["permissions off", {}],
			["permissions on", { permissions: { policy: "allow" } }]
		].map(([label, options]) => ({ mode, runtime, label, options }))
	)
);

/** The same steps on plain classes. */
const TWIN = runSteps(makeClasses());

describe("the plain twin", () => {
	it("stores and finds a function key, member and value as it was passed", () => {
		expect(TWIN.map["brand set and has a function key"]).toEqual({ value: [true, 1] });
		expect(TWIN.map["member set, brand has"]).toEqual({ value: [true, 1] });
		expect(TWIN.map["brand get of a function value"]).toEqual({ value: true });
		expect(TWIN.map["brand forEach hands its callback the value, the key and the instance"]).toEqual({ value: [[true, "k", true]] });
		expect(TWIN.set["brand add and has a function"]).toEqual({ value: true });
		expect(TWIN["weak map"]["brand set and has a function key"]).toEqual({ value: [true, 1] });
		expect(TWIN["weak set"]["member add, brand has"]).toEqual({ value: true });
	});
});

describe.each(CONFIGS)("function keys and values on a constructed instance ($mode, $runtime, $label)", ({ mode, runtime, options }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	/**
	 * Load the fixture, with its files loaded.
	 * @returns {Promise<object>} The api.
	 */
	async function load() {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, ...options });
		await api.kinds.ready();
		return api;
	}

	it("outside a run, constructed by module code through self: each step answers as on plain classes", async () => {
		await load();
		expect(await api.maker.instances()).toEqual(TWIN);
	});

	it("outside a run, constructed by the host through api: each step answers as on plain classes", async () => {
		await load();
		expect(runSteps(api.kinds)).toEqual(TWIN);
	});

	describe.each([
		["with no tree of its own", false],
		["with a tree of its own", true]
	])("in a run %s", (_where, ownTree) => {
		/**
		 * Run `fn` in a run, after the run mounts a module when `ownTree` is set.
		 * @param {function(): *} fn - The code to run there.
		 * @returns {Promise<*>} What it returned.
		 */
		function inRun(fn) {
			return api.slothlet.context.run({}, async () => {
				if (ownTree) await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
				return fn();
			});
		}

		it("constructed by module code through self: each step answers as on plain classes", async () => {
			await load();
			expect(await inRun(() => api.maker.instances())).toEqual(TWIN);
		});

		it("constructed by the host through api: each step answers as on plain classes", async () => {
			await load();
			expect(
				await inRun(async () => {
					await api.kinds.ready();
					return runSteps(api.kinds);
				})
			).toEqual(TWIN);
		});
	});
});
