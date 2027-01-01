/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-brand-class-instances.test.vitest.mjs
 *	@Date: 2026-12-01T07:09:14-08:00 (1796137754)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:44:08-08:00 (1798825448)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview Built-in methods on an instance a run constructs through its view of a class that extends a built-in
 * data type answer as on a plain instance (#981, #1111).
 * @description
 * A class extending `Map`, `Set`, `Date`, `Uint8Array` or `RegExp` (and a `Map` subclass with `#private` fields) is
 * constructed inside a run, by module code through `self` and by the host through `api`. On each instance, every step
 * runs through the member path (`x.get(k)`) and as a brand call (`Map.prototype.get.call(x, k)`), each on a fresh
 * instance, and both answer as the same steps on plain classes (the twin): the same values, and the same refusal for a
 * method of another kind. Eager and lazy, async and live, permissions off and on, full and partial isolation, in a run
 * with no tree of its own and in one that has one.
 *
 * Fixture: `api_tests/api_test_run_brand_gaps` (`lib/rows.mjs` holds the steps), and
 * `api_test_run_write_copies_extra` as the module the run mounts.
 * @module tests/vitests/suites/context/run-brand-class-instances
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { makeClasses, runInstanceRows } from "../../../../api_tests/api_test_run_brand_gaps/lib/rows.mjs";

const BASE = path.resolve("api_tests/api_test_run_brand_gaps/api");
const EXTRA = path.resolve("api_tests/api_test_run_write_copies_extra/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		[
			["permissions off", {}],
			["permissions on", { permissions: { policy: "allow" } }]
		].flatMap(([label, options]) => ["full", "partial"].map((isolation) => ({ mode, runtime, label, options, isolation })))
	)
);

/** The same steps on plain classes. */
const TWIN = runInstanceRows(makeClasses());

describe("the plain twin", () => {
	it("answers the steps as plain JavaScript does", () => {
		expect(TWIN.map.instanceOfClass).toBe(true);
		expect(TWIN.map.instanceOfBuiltin).toBe(true);
		expect(TWIN.map.steps.get).toEqual({ member: { value: 1 }, brand: { value: 1 } });
		expect(TWIN.map.steps.set).toEqual({ member: { value: [true, 2] }, brand: { value: [true, 2] } });
		expect(TWIN.map.steps["refused by another kind"]).toEqual({ member: { threw: "TypeError" }, brand: { threw: "TypeError" } });
		expect(TWIN.set.steps.add.brand).toEqual({ value: [true, true] });
		expect(TWIN.date.steps.setTime.brand).toEqual({ value: [5, 5] });
		expect(TWIN["typed array"].steps.fill.brand).toEqual({ value: [true, 7, 7] });
		expect(TWIN.regexp.steps.test.brand).toEqual({ value: [true, 3] });
		expect(TWIN["map with #private fields"].steps.secret.member).toEqual({ value: 3 });
	});
});

describe.each(CONFIGS)(
	"built-in methods on an instance a run constructs ($mode, $runtime, $label, $isolation isolation)",
	({ mode, runtime, options, isolation }) => {
		let api;

		afterEach(async () => {
			api = await shutdownTestApi(api);
		});

		/**
		 * Load the fixture, with its files loaded.
		 * @returns {Promise<object>} The api.
		 */
		async function load() {
			api = await slothlet({ base: BASE, mode, runtime, silent: true, scope: { isolation }, ...options });
			await api.kinds.ready();
			return api;
		}

		/**
		 * Run `fn` in a run, after the run mounts a module when `ownTree` is set.
		 * @param {boolean} ownTree - Whether the run gets a tree of its own first.
		 * @param {function(): *} fn - The code to run there.
		 * @returns {Promise<*>} What it returned.
		 */
		function inRun(ownTree, fn) {
			return api.slothlet.context.run({}, async () => {
				if (ownTree) await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
				return fn();
			});
		}

		describe.each([
			["with no tree of its own", false],
			["with a tree of its own", true]
		])("in a run %s", (_where, ownTree) => {
			it("constructed by module code through self: each step answers as on plain classes", async () => {
				await load();
				const seen = await inRun(ownTree, () => api.maker.instances());
				expect(seen).toEqual(TWIN);
			});

			it("constructed by the host through api: each step answers as on plain classes", async () => {
				await load();
				const seen = await inRun(ownTree, async () => {
					await api.kinds.ready();
					return runInstanceRows(api.kinds);
				});
				expect(seen).toEqual(TWIN);
			});
		});
	}
);
