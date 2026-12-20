/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/getter-answer-twin.test.vitest.mjs
 *	@Date: 2026-12-19T19:41:23-08:00 (1797738083)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T23:06:45-08:00 (1797750405)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A getter's answer read from module code as plain JavaScript reads it (#1469): one call of the getter per
 * read, its error passed through, a primitive handed out as it is, the same answer as the same node and a new object as a
 * new node, a run of reads that leaves nothing behind, a node for an old answer that goes once nothing holds it, and a
 * node for an old answer that no longer decides a read below the path once the getter answers a primitive. The getter
 * and data twins are compared inside `run()` and a partial `scope()` as well.
 * @module tests/vitests/suites/permissions/getter-answer-twin
 */

import path from "node:path";
import v8 from "node:v8";
import vm from "node:vm";
import { setImmediate as turn } from "node:timers/promises";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";
import { loadTwins } from "../../setup/getter-data-twin.mjs";

const FIXTURE = path.resolve("api_tests/api_test_getter_answer_twin");

// The fixture's memory rows run full collections in the middle of module code: the test process hands it the collector.
v8.setFlagsFromString("--expose-gc");
globalThis[Symbol.for("slothlet.test.getterAnswerTwin.collect")] = vm.runInNewContext("gc");

/** The reads a run of the memory rows makes: few enough that the row takes seconds on a slow runner. */
const READS = 2000;

/** The answers the yardstick keeps: what a node made for each costs while something holds it. */
const KEPT = 1000;

/**
 * The share of a kept node each read may leave behind: far below one node per read, far above the engine's own tables
 * growing in steps.
 */
const SHARE = 0.25;

/**
 * Load the base, `ns` and `user`.
 * @param {object} config - The matrix configuration.
 * @param {object} [permissions={}] - The permission settings.
 * @returns {Promise<object>} The composed api.
 */
async function load(config, permissions = {}) {
	const api = await slothlet({ ...config, base: path.join(FIXTURE, "base"), silent: true, permissions });
	await api.slothlet.api.add("ns", path.join(FIXTURE, "ns"), { id: "ns" });
	await api.slothlet.api.add("user", path.join(FIXTURE, "user"), { id: "user" });
	await api.user.reset();
	return api;
}

/** The contexts the twin rows run in beyond those of the getter-data-twin suite. */
const CONTEXTS = [
	["inside run()", (api, fn) => api.slothlet.context.run({}, fn)],
	["inside a partial scope()", (api, fn) => api.slothlet.context.scope({ context: {}, isolation: "partial", fn })],
	[
		"inside a partial scope() in run()",
		(api, fn) => api.slothlet.context.run({}, () => api.slothlet.context.scope({ context: {}, isolation: "partial", fn }))
	]
];

/** The rules the twin rows run under, written for a twin's key. */
const TARGETS = [
	["no rules", null],
	["the member's own path", (key) => `ns.${key}`],
	["everything below the member", (key) => `ns.${key}.**`],
	["a function below the member", (key) => `ns.${key}.fn`]
];

describe.each(getMatrixConfigs({}))("getter answer twin: plain JavaScript reads > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	it("runs the getter exactly once for each read of it, as plain JS does", async () => {
		api = await load(config);
		expect(await api.user.callCounts()).toEqual({ itself: 1, member: 1, deep: 1, has: 1, keys: 1, twice: 2 });
	});

	it("passes the getter's own error through to the reader", async () => {
		api = await load(config);
		expect(await api.user.readBroken()).toEqual({ same: true, name: "RangeError", message: "the getter failed" });
	});

	it("hands out a primitive answer as it is, as the data member holding it does", async () => {
		api = await load(config);
		const { getter, data } = await api.user.readPrimitive();
		expect(getter).toEqual({ type: "string", value: "text" });
		expect(getter).toEqual(data);
	});

	it("hands out the same node for the same answer, and a new one for each new object, as plain JS does", async () => {
		api = await load(config);
		expect(await api.user.identities()).toEqual({
			d: { same: true, s: "value", innerT: "deep" },
			stable: { same: true, s: "value", innerT: "deep" },
			fresh: { same: false, s: "value", innerT: "deep" }
		});
	});

	it.each(["stable", "fresh", "d"])(`keeps the heap flat over ${READS} reads of ns.%s in one turn`, async (key) => {
		api = await load(config);
		// Measured against what the same run keeps when it holds every answer, so the bound follows the build being run.
		const perNode = (await api.user.heldGrowth(KEPT)) / KEPT;
		const growth = await api.user.heapGrowth(key, READS);
		expect(growth).toBeLessThan(READS * perNode * SHARE);
	});

	it("lets the node for an old answer go once the getter answers another object and nothing holds it", async () => {
		api = await load(config);
		expect(await api.user.holdSwing()).toEqual(["value", "next"]);
		// A weak reference holds its target until the turn that made it ends.
		await turn();
		expect(await api.user.swingReleased()).toBe(true);
	});

	it("decides a read below the getter's path by its last object answer only while it answers one", async () => {
		/**
		 * What a read through the answer the module kept answers under a deny on the getter's path added after it.
		 * @param {boolean} toPrimitive - Whether the getter answers a primitive by then.
		 * @returns {Promise<object>} The outcome.
		 */
		const outcome = async (toPrimitive) => {
			api = await load(config, { mode: "on", policy: "allow", rules: [] });
			expect(await api.user.keepSwing()).toBe("value");
			if (toPrimitive) expect(await api.user.swingToPrimitive()).toBe("text");
			api.slothlet.permissions.rules.add({ caller: "user.**", target: "ns.swing", effect: "deny" });
			const answered = await api.user.readKept();
			await api.shutdown();
			api = null;
			return answered;
		};
		// While the getter answers the object, the rule covers what it holds; once it answers a primitive, the object the
		// module kept is no longer what the path holds.
		expect({ whileAnswered: await outcome(false), afterPrimitive: await outcome(true) }).toEqual({
			whileAnswered: { error: "PERMISSION_DENIED" },
			afterPrimitive: { value: "value" }
		});
	});
});

describe.each(getMatrixConfigs({}))("getter answer twin: functions an answer holds > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	it.each([
		["no rules", null],
		["a rule on the function's path", (key) => `ns.${key}h.fn`],
		["a rule on everything below the member", (key) => `ns.${key}h.**`]
	])("calls the function a getter's answer holds as the data member's under %s", async (_label, forKey) => {
		const answers = {};
		for (const key of ["d", "n"]) {
			api = await load(
				config,
				forKey === null ? {} : { mode: "on", policy: "allow", rules: [{ caller: "user.**", target: forKey(key), effect: "deny" }] }
			);
			answers[key] = await api.user.callTwinFunction(key);
			await api.shutdown();
			api = null;
		}
		const allowed = { value: "called" };
		const denied = { error: "PERMISSION_DENIED" };
		expect(answers.d).toEqual(
			forKey === null ? { raw: allowed, callback: allowed, api: allowed } : { raw: denied, callback: denied, api: denied }
		);
		expect(answers.n).toEqual(answers.d);
	});
});

describe.each(getMatrixConfigs({}))("getter answer twin: run() and partial scope() > Config: $name", ({ config }) => {
	for (const [context, within] of CONTEXTS) {
		it.each(TARGETS)(`${context}, the module reads the getter twin as the data twin under %s`, async (_label, forKey) => {
			const answers = {};
			for (const key of ["d", "n"]) {
				const api = await loadTwins(config, forKey === null ? null : forKey(key));
				try {
					answers[key] = await within(api, () => api.user.probe("", key));
				} finally {
					await api.shutdown();
				}
			}
			expect(answers.n).toEqual(answers.d);
		});
	}
});
