/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/getter-data-twin.test.vitest.mjs
 *	@Date: 2026-12-19T13:34:21-08:00 (1797716061)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T17:10:33-08:00 (1797729033)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A getter's object answer is held to the rules as the same object stored as a data member is: the plain
 * object, read by the module itself, handed by it to another module, returned by it to the host, and after the getter's
 * node is replaced.
 *
 * @description
 * Fixture `api_test_getter_data_twin` (see `tests/vitests/setup/getter-data-twin.mjs`): `ns` holds the data member `d`
 * and a getter `n`, each an object of the same shape (a string `s`, a function `fn`, a nested object `inner` with `t`
 * and `g`). The other shapes run in the `getter-data-twin-*` files. The data twin is the reference for every row.
 *
 * @module tests/vitests/suites/permissions/getter-data-twin
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";
import { describeGetterDataTwin, bothTwins, loadTwins, inContext, TWIN_CONTEXTS, TWIN_FIXTURE } from "../../setup/getter-data-twin.mjs";

describeGetterDataTwin("a plain object", "");

/** A deny of the twin's own path and of everything below it. */
const HANDED_TARGETS = [
	["the member's own path", (key) => `ns.${key}`],
	["everything below", (key) => `ns.${key}.**`]
];

/**
 * Run an operation, reporting what it gave or threw.
 * @param {Function} operation - The operation.
 * @returns {{value?: unknown, error?: string}} The outcome.
 */
const attempt = (operation) => {
	try {
		return { value: operation() };
	} catch (error) {
		return { error: error?.code ?? String(error?.name ?? error) };
	}
};

describe.each(getMatrixConfigs({}))("getter data twin: what the module reads, handed on > Config: $name", ({ config }) => {
	for (const context of TWIN_CONTEXTS) {
		it.each(HANDED_TARGETS)(
			`${context}, a module the rules allow reads through the twin handed to it under a deny on %s as through the data twin`,
			async (_label, forKey) => {
				const { data, getter } = await bothTwins(config, forKey, context, (api, key) => api.user.handOn(key));
				expect(getter).toEqual(data);
			}
		);

		it.each(HANDED_TARGETS)(
			`${context}, the host reads through the twin the module returns under a deny on %s as through the data twin`,
			async (_label, forKey) => {
				const { data, getter } = await bothTwins(config, forKey, context, async (api, key) => {
					const held = await api.user.give(key);
					return {
						s: attempt(() => held.s),
						innerT: attempt(() => held.inner.t),
						keys: attempt(() => Object.keys(held).join(",")),
						serialize: attempt(() => JSON.stringify(held))
					};
				});
				expect(getter).toEqual(data);
			}
		);
	}
});

describe.each(getMatrixConfigs({}))("getter data twin: the host and a replaced getter > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	it("the host reads the getter twin's object itself under a deny for the module", async () => {
		api = await loadTwins(config, "ns.n");
		expect(api.ns.n.s).toBe("value");
		expect(api.ns.n.fn()).toBe(1);
		expect(api.ns.n.inner.g()).toBe(2);
	});

	it.each([
		["no rules", null],
		["a deny on the member's own path", "ns.n"],
		["a deny on the member's own path, :write", "ns.n:write"]
	])(
		"once a function node replaces the getter, a write below it is decided as on an instance that never had the getter, under %s",
		async (_label, target) => {
			const permissions = target === null ? {} : { mode: "on", policy: "allow", rules: [{ caller: "user.**", target, effect: "deny" }] };
			const replaced = path.resolve("api_tests/api_test_getter_data_twin_replaced/ns");
			// The getter read first, so its answer was handed out, then the node holding it replaced by one holding a function.
			api = await loadTwins(config, target);
			await api.user.probe("", "n");
			await api.slothlet.api.remove("ns");
			await api.slothlet.api.add("ns", replaced, { id: "ns-replaced" });
			const afterRead = await api.user.writeUnder();
			await api.shutdown();
			// A fresh instance that only ever held the function.
			api = await slothlet({ ...config, base: path.join(TWIN_FIXTURE, "base"), silent: true, permissions });
			await api.slothlet.api.add("ns", replaced, { id: "ns-replaced" });
			await api.slothlet.api.add("user", path.join(TWIN_FIXTURE, "user"), { id: "user" });
			const fresh = await api.user.writeUnder();
			expect(afterRead).toEqual(fresh);
		}
	);

	it.each(TWIN_CONTEXTS)("%s, the module reads the getter twin and the data twin alike with no rules", async (context) => {
		api = await loadTwins(config, null);
		const answers = await inContext(api, context, async () => ({ d: await api.user.probe("", "d"), n: await api.user.probe("", "n") }));
		expect(answers.n).toEqual(answers.d);
	});
});
