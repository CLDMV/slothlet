/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/getter-result-deny.test.vitest.mjs
 *	@Date: 2026-12-18T01:00:42-08:00 (1797584442)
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
 * @fileoverview A deny rule on a getter's path protects the object the getter returns, as the same rule protects
 * the same object stored as a data member.
 *
 * @description
 * Fixture `api_test_getter_result_deny`: `ns` exports a getter `n` answering a fresh object holding a data member `s`
 * and a function `fn` on every read, beside the same object stored as the data member `d`; `user` reads, calls and
 * writes through both under `self`, reporting what each answered.
 *
 * Each row runs an operation through the getter under a rule naming the getter's path, and the same operation through
 * the data member under the same rule naming the data member's path, each in an instance of its own, and expects the
 * getter's answer to equal the data member's: the data member is the reference, so no expected value is written by
 * hand. The host keeps getting the object itself.
 *
 * @module tests/vitests/suites/permissions/getter-result-deny
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_getter_result_deny");

/** Denies `user` one target, or nothing for null. */
const denyTarget = (target) =>
	target === null ? {} : { mode: "on", policy: "allow", rules: [{ caller: "user.**", target, effect: "deny" }] };

/** Each operation through the getter, and the same operation through the data member. */
const OPERATIONS = [
	["a read through the answer", "readS", "readDataS"],
	["a call of a function the answer holds", "callFn", "callDataFn"],
	["the read of the member itself", "readGetter", "readData"],
	["a write under the answer", "writeS", "writeDataS"]
];

/** The rules each operation runs under, written for a member's key. */
const TARGETS = [
	["no rules", null],
	["the member's own path", (key) => `ns.${key}`],
	["everything below the member", (key) => `ns.${key}.**`],
	["a function below the member", (key) => `ns.${key}.fn`]
];

const ROWS = TARGETS.flatMap(([target, forKey]) =>
	OPERATIONS.map(([operation, getterOp, dataOp]) => ({ target, forKey, operation, getterOp, dataOp }))
);

describe.each(getMatrixConfigs({}))("getter result deny: a rule on the getter's path > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Load the base, `ns` and `user`.
	 * @param {object} [permissions={}] - The permission settings.
	 * @returns {Promise<object>} The composed api.
	 */
	async function load(permissions = {}) {
		api = await slothlet({
			...config,
			base: path.join(FIXTURE, "base"),
			silent: true,
			permissions
		});
		await api.slothlet.api.add("ns", path.join(FIXTURE, "ns"), { id: "ns" });
		await api.slothlet.api.add("user", path.join(FIXTURE, "user"), { id: "user" });
		return api;
	}

	/**
	 * What an operation answers through the data member and through the getter, each under the rule written for its own
	 * key, each in an instance of its own.
	 * @param {object} row - The row.
	 * @param {boolean} inRun - Whether the operation runs inside a full run.
	 * @returns {Promise<{data: object, getter: object}>} Both answers.
	 */
	async function both({ forKey, getterOp, dataOp }, inRun) {
		const answers = {};
		for (const [key, operation] of [
			["d", dataOp],
			["n", getterOp]
		]) {
			await load(denyTarget(forKey === null ? null : forKey(key)));
			answers[key] = inRun
				? await api.slothlet.context.scope({ context: {}, isolation: "full", fn: async () => api.user[operation]() })
				: await api.user[operation]();
			await api.shutdown();
			api = null;
		}
		return { data: answers.d, getter: answers.n };
	}

	it.each(ROWS)("$operation answers as through the data member under a deny on $target", async (row) => {
		const { data, getter } = await both(row, false);
		expect(getter).toEqual(data);
	});

	it.each(ROWS)("inside a full run, $operation answers as through the data member under a deny on $target", async (row) => {
		const { data, getter } = await both(row, true);
		expect(getter).toEqual(data);
	});

	it("the host keeps getting the object itself while the module is denied", async () => {
		await load(denyTarget("ns.n"));
		expect(api.ns.n.s).toBe("value");
		expect(api.ns.n.fn()).toBe(1);
	});
});
