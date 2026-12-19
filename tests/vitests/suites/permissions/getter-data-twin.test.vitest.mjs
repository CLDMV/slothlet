/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/getter-data-twin.test.vitest.mjs
 *	@Date: 2026-12-19T13:34:21-08:00 (1797716061)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T14:15:17-08:00 (1797718517)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A getter's object answer is held to the rules as the same object stored as a data member is.
 *
 * @description
 * Fixture `api_test_getter_data_twin`: `ns` holds the data member `d` and a getter `n`, each an object of the same shape
 * (a string `s`, a function `fn`, a nested object `inner` with `t` and `g`). `user` runs the same reads, calls, writes,
 * listings and serialization through each twin and reports what each answered.
 *
 * For every rule set below, written once for `d` and once for `n` (a deny on the member's own path, on a member below
 * it, on everything below it, and each at the `:call` and `:write` levels), the getter twin answers exactly what the
 * data twin answers: the data twin is the reference, so no expected value is written by hand. Rows run in eager and
 * lazy, async and live, outside any run and inside a full run.
 *
 * @module tests/vitests/suites/permissions/getter-data-twin
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_getter_data_twin");

/**
 * The rule targets, each written for a twin's key. `null` is the run with no rules.
 * @type {Array<[string, ((key: string) => string)|null]>}
 */
const TARGETS = [
	["no rules", null],
	["the member's own path", (key) => `ns.${key}`],
	["a data member below", (key) => `ns.${key}.s`],
	["a function below", (key) => `ns.${key}.fn`],
	["a nested object below", (key) => `ns.${key}.inner`],
	["everything below", (key) => `ns.${key}.**`],
	["the member's own path, :call", (key) => `ns.${key}:call`],
	["everything below, :call", (key) => `ns.${key}.**:call`],
	["a function below, :call", (key) => `ns.${key}.fn:call`],
	["the member's own path, :write", (key) => `ns.${key}:write`],
	["everything below, :write", (key) => `ns.${key}.**:write`],
	["a data member below, :write", (key) => `ns.${key}.s:write`],
	["the member's own path, :read", (key) => `ns.${key}:read`],
	["everything below, :read", (key) => `ns.${key}.**:read`]
];

describe.each(getMatrixConfigs({}))("getter data twin > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Load the base, `ns` and `user` under a deny of one target for `user`.
	 * @param {string|null} target - The target denied, or null for no rules.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(target) {
		const permissions = target === null ? {} : { mode: "on", policy: "allow", rules: [{ caller: "user.**", target, effect: "deny" }] };
		api = await slothlet({ ...config, base: path.join(FIXTURE, "base"), silent: true, permissions });
		await api.slothlet.api.add("ns", path.join(FIXTURE, "ns"), { id: "ns" });
		await api.slothlet.api.add("user", path.join(FIXTURE, "user"), { id: "user" });
		return api;
	}

	/**
	 * What the data twin answers under its rule, and what the getter twin answers under the same rule written for it.
	 * Each twin gets a fresh instance, so neither sees a change made through the other.
	 * @param {((key: string) => string)|null} forKey - The target for a key, or null.
	 * @param {boolean} inRun - Whether the probe runs inside a full run.
	 * @returns {Promise<{data: object, getter: object}>} Both answers.
	 */
	async function both(forKey, inRun) {
		const answers = {};
		for (const key of ["d", "n"]) {
			await load(forKey === null ? null : forKey(key));
			answers[key] = inRun
				? await api.slothlet.context.scope({ context: {}, isolation: "full", fn: async () => api.user.probe(key) })
				: await api.user.probe(key);
			await api.shutdown();
			api = null;
		}
		return { data: answers.d, getter: answers.n };
	}

	it.each(TARGETS)("a deny on %s answers the getter twin as the data twin", async (_label, forKey) => {
		const { data, getter } = await both(forKey, false);
		expect(getter).toEqual(data);
	});

	it.each(TARGETS)("inside a full run, a deny on %s answers the getter twin as the data twin", async (_label, forKey) => {
		const { data, getter } = await both(forKey, true);
		expect(getter).toEqual(data);
	});

	it("the host reads the getter twin's object itself under a deny for the module", async () => {
		await load("ns.n");
		expect(api.ns.n.s).toBe("value");
		expect(api.ns.n.fn()).toBe(1);
		expect(api.ns.n.inner.g()).toBe(2);
	});
});
