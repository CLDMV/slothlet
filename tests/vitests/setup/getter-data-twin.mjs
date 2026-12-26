/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/getter-data-twin.mjs
 *	@Date: 2026-12-19T16:00:00-08:00 (1797724800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T16:00:00-08:00 (1797724800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Shared body of the getter-data-twin tests: what a getter answers is held to the rules as the same value
 * stored as a data member is.
 *
 * @description
 * Fixture `api_test_getter_data_twin`: `ns` holds pairs of values of the same shape, each stored as the data member
 * `d<Shape>` and answered by a getter `n<Shape>` (a plain object, a deep-frozen object, an array, a `Map`, a Proxy, an
 * instance of a class, a function with members, a class). `user` runs the same reads, calls, writes, descriptions,
 * listings and serialization through each twin and reports what each answered.
 *
 * For every rule set (a deny on the member's own path, on members below it, on everything below it, and each at the
 * `:call`, `:write` and `:read` levels), written once for the data twin and once for the getter twin, the getter twin
 * answers exactly what the data twin answers. The data twin is the reference, so no expected value is written by hand.
 * Rows run in every mode and runtime, outside any run, inside a full run, and inside a full run opened in a full run.
 *
 * The shapes are spread over the `suites/permissions/getter-data-twin*.test.vitest.mjs` files (see
 * {@link describeGetterDataTwin}) so each file finishes in a few minutes.
 * @module tests/vitests/setup/getter-data-twin
 */

import path from "node:path";
import { describe, it, expect } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "./vitest-helper.mjs";

/** The fixture. */
export const TWIN_FIXTURE = path.resolve("api_tests/api_test_getter_data_twin");

/**
 * The rule targets every shape runs under, each written for a twin's key. `null` is the run with no rules.
 * @type {Array<[string, ((key: string) => string)|null]>}
 */
export const TWIN_TARGETS = [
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

/** Where a probe runs: outside any run, inside a full run, or inside a full run opened in a full run. */
export const TWIN_CONTEXTS = ["outside a run", "inside a full run", "inside a nested full run"];

/**
 * Load the base and every module of the fixture, under a deny of one target for `user`.
 * @param {object} config - The matrix configuration.
 * @param {string|null} target - The target denied, or null for no rules.
 * @returns {Promise<object>} The composed api.
 */
export async function loadTwins(config, target) {
	const permissions = target === null ? {} : { mode: "on", policy: "allow", rules: [{ caller: "user.**", target, effect: "deny" }] };
	const api = await slothlet({ ...config, base: path.join(TWIN_FIXTURE, "base"), silent: true, permissions });
	await api.slothlet.api.add("ns", path.join(TWIN_FIXTURE, "ns"), { id: "ns" });
	await api.slothlet.api.add("user", path.join(TWIN_FIXTURE, "user"), { id: "user" });
	await api.slothlet.api.add("other", path.join(TWIN_FIXTURE, "other"), { id: "other" });
	await api.slothlet.api.add("acc", path.join(TWIN_FIXTURE, "acc"), { id: "acc" });
	await api.slothlet.api.add("accInst", path.join(TWIN_FIXTURE, "accInst"), { id: "accInst" });
	return api;
}

/**
 * Run an operation in one of {@link TWIN_CONTEXTS}.
 * @param {object} api - The composed api.
 * @param {string} context - The context.
 * @param {function(): Promise<*>} fn - The operation.
 * @returns {Promise<*>} What it answered.
 */
export async function inContext(api, context, fn) {
	if (context === "outside a run") return fn();
	const run = (inner) => api.slothlet.context.scope({ context: {}, isolation: "full", fn: inner });
	if (context === "inside a full run") return run(fn);
	return run(() => run(fn));
}

/**
 * What the data twin answers under its rule, and what the getter twin answers under the same rule written for it. Each
 * twin gets a fresh instance, so neither sees a change made through the other.
 * @param {object} config - The matrix configuration.
 * @param {((key: string) => string)|null} forKey - The target for a twin's key, or null.
 * @param {string} context - Where the probe runs.
 * @param {function(object, string): Promise<*>} probe - Runs the probe for a twin: "d" or "n".
 * @param {function(string): string} [keyOf] - The twin's key on `ns` the target is written for.
 * @returns {Promise<{data: *, getter: *}>} Both answers.
 */
export async function bothTwins(config, forKey, context, probe, keyOf = (key) => key) {
	const answers = {};
	for (const key of ["d", "n"]) {
		const api = await loadTwins(config, forKey === null ? null : forKey(keyOf(key)));
		try {
			answers[key] = await inContext(api, context, () => probe(api, key));
		} finally {
			await api.shutdown();
		}
	}
	return { data: answers.d, getter: answers.n };
}

/**
 * Describe the twin rows of one shape: for every matrix configuration, context and target, the getter twin answers the
 * data twin's answer.
 * @param {string} label - The shape's name in the test titles.
 * @param {string} shape - The shape's suffix on `ns`: "" for the plain object, or "Frozen", "Arr", "Map", "Proxy", "Inst",
 *   "Func", "Class".
 * @param {Array<[string, ((key: string) => string)|null]>} [extraTargets=[]] - Targets this shape runs under besides
 *   {@link TWIN_TARGETS}.
 * @returns {void}
 */
export function describeGetterDataTwin(label, shape, extraTargets = []) {
	const targets = [...TWIN_TARGETS, ...extraTargets];
	describe.each(getMatrixConfigs({}))(`getter data twin: ${label} > Config: $name`, ({ config }) => {
		for (const context of TWIN_CONTEXTS) {
			it.each(targets)(`${context}, a deny on %s answers the getter twin as the data twin`, async (_label, forKey) => {
				const { data, getter } = await bothTwins(
					config,
					forKey,
					context,
					(api, key) => api.user.probe(shape, key),
					(key) => `${key}${shape}`
				);
				expect(getter).toEqual(data);
			});
		}
	});
}

/**
 * Describe the rows of the members of the exported class instances: an accessor of the instance's own (`own`, `owno`)
 * and one of its class's prototype (`p`, `po`) answer as the data member of the same shape (`dd`, `ddo`), under the same
 * rule written for each, for the instance a module exports by name (`acc.accInst`) and the one a module is
 * (`accInst`).
 * @returns {void}
 */
export function describeInstanceAccessorTwins() {
	const PAIRS = [
		["own", "dd"],
		["p", "dd"],
		["owno", "ddo"],
		["po", "ddo"]
	];
	const WHERE = [
		["acc", "acc.accInst"],
		["inst", "accInst"]
	];
	const TARGETS = [
		["no rules", null],
		["the member's own path", (at) => at],
		["everything below the member", (at) => `${at}.**`],
		["the member's own path, :read", (at) => `${at}:read`],
		["the member's own path, :write", (at) => `${at}:write`]
	];
	const rows = WHERE.flatMap(([where, base]) =>
		PAIRS.flatMap(([accessor, data]) =>
			TARGETS.map(([label, forPath]) => ({
				where,
				base,
				accessor,
				data,
				label,
				forPath,
				getterAt: `${base}.${accessor}`,
				dataAt: `${base}.${data}`
			}))
		)
	);
	describe.each(getMatrixConfigs({}))("getter data twin: accessors of an exported class instance > Config: $name", ({ config }) => {
		for (const context of TWIN_CONTEXTS) {
			it.each(rows)(`${context}, $getterAt answers as $dataAt under a deny on $label`, async ({ where, base, accessor, data, forPath }) => {
				const answers = {};
				for (const member of [data, accessor]) {
					const api = await loadTwins(config, forPath === null ? null : forPath(`${base}.${member}`));
					try {
						answers[member] = await inContext(api, context, () => api.user.probeInstance(where, member));
					} finally {
						await api.shutdown();
					}
				}
				// An accessor of the class's prototype is no own member of the instance, so plain JavaScript lists it nowhere a
				// data member is listed: the listing is left out of that comparison.
				if (accessor === "p" || accessor === "po") {
					delete answers[accessor].listed;
					delete answers[data].listed;
				}
				expect(answers[accessor]).toEqual(answers[data]);
			});
		}
	});
}
