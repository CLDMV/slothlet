/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/caller-eager-lazy-unloaded-reference.test.vitest.mjs
 *	@Date: 2026-12-09T07:21:50-08:00 (1796829710)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T08:25:06-08:00 (1796833506)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A reference to a node read while the node is not loaded is decided as eager decides it.
 *
 * @description
 * The host reads a function or a member of a node whose file has not loaded, and a module's code that nothing waits on
 * (a resumed closure, a timer callback, file-level code) uses it later. Eager and lazy give the same answer in every shape,
 * on both runtimes.
 *
 * Each shape is run once per rule set, mode and runtime, and each answer is the one listed.
 *
 * @module tests/vitests/suites/permissions/caller-eager-lazy-unloaded-reference
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_unloaded_reference_calls/api");

const DENIED = "PERMISSION_DENIED";

const RULES = {
	none: [],
	"deny alpha": [{ caller: "alpha.**", target: "vault.**", effect: "deny" }],
	"deny runner": [{ caller: "runner.**", target: "vault.**", effect: "deny" }],
	"deny wtop": [{ caller: "wtop.**", target: "vault.**", effect: "deny" }]
};

/**
 * The error code, or the message.
 * @param {*} error - What was thrown.
 * @returns {string} The code.
 */
const code = (error) => error?.code ?? String(error?.message ?? error);

/**
 * Build an api, run the body, and answer its value or its error code.
 * @param {"eager"|"lazy"} mode - Composition mode.
 * @param {"live"|"async"} runtime - Runtime.
 * @param {object[]} rules - Permission rules.
 * @param {function(object): Promise<*>} body - The shape.
 * @returns {Promise<*>} The value, or the error code.
 */
async function withApi(mode, runtime, rules, body) {
	const api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { policy: "allow", rules } });
	try {
		return await body(api);
	} catch (error) {
		return code(error);
	} finally {
		await api.shutdown();
	}
}

/** Each shape, with the answer per rule set (the same in both modes and on both runtimes). */
const SHAPES = [
	{
		title: "a closure of a module reads a member of the host's reference after an await",
		run: (api) => async () => {
			await api.runner.call(() => 1);
			await api.alpha.readLater(() => 1);
			return await api.runner.call(await api.alpha.readLater(api.vault));
		},
		// Once resumed, the closure no longer names the single call waiting on it, so it is an unaccounted call with no reader. An unaccounted call is refused whatever the rules say, with none included.
		answers: { none: DENIED, "deny alpha": DENIED, "deny runner": DENIED, "deny wtop": DENIED }
	},
	{
		title: "a timer callback of a module calls the host's reference while another module's call waits on it",
		run: (api) => async () => {
			await api.runner.call(() => 1);
			await api.alpha.schedule(() => 1);
			const ref = api.vault.get;
			return await api.runner.call(() => api.alpha.schedule(ref));
		},
		answers: { none: "SECRET", "deny alpha": DENIED, "deny runner": "SECRET", "deny wtop": "SECRET" }
	},
	{
		title: "a timer callback of a module calls the host's reference with no call waiting on it",
		run: (api) => async () => {
			await api.runner.call(() => 1);
			await api.alpha.schedule(() => 1);
			const ref = api.vault.get;
			return await api.alpha.schedule(ref);
		},
		answers: { none: "SECRET", "deny alpha": DENIED, "deny runner": "SECRET", "deny wtop": "SECRET" }
	},
	{
		title: "a module calls a reference it read through self, while another module's call is running",
		run: (api) => async () => {
			await api.runner.call(() => 1);
			await api.alpha.stash();
			return await api.runner.call(() => api.alpha.useStored());
		},
		answers: { none: "SECRET", "deny alpha": DENIED, "deny runner": "SECRET", "deny wtop": "SECRET" }
	},
	{
		title: "a module calls a reference it read through self, while a third module's call is held open",
		run: (api) => async () => {
			await api.runner.call(() => 1);
			await api.other.hold(Promise.resolve());
			await api.alpha.stash();
			let release;
			const held = api.other.hold(new Promise((resolve) => (release = resolve)));
			try {
				return await api.alpha.useStored();
			} finally {
				release();
				await held;
			}
		},
		answers: { none: "SECRET", "deny alpha": DENIED, "deny runner": "SECRET", "deny wtop": "SECRET" }
	},
	{
		title: "a module's file-level code calls a path from a timer it started",
		run: (api) => async () => api.wtop.probe(),
		answers: { none: "SECRET", "deny alpha": "SECRET", "deny runner": "SECRET", "deny wtop": DENIED }
	}
];

for (const shape of SHAPES) {
	describe.each(["live", "async"])(`${shape.title} > %s`, (runtime) => {
		describe.each(Object.keys(RULES))("%s", (ruleSet) => {
			it.each(["eager", "lazy"])("answers %s the same", async (mode) => {
				expect(await withApi(mode, runtime, RULES[ruleSet], (api) => shape.run(api)())).toBe(shape.answers[ruleSet]);
			});
		});
	});
}

/**
 * The host reads `api.vault.get`, a module wraps it in a closure that calls it after an await, and another module runs that
 * closure after the host's read: no call accounts for the resumed code.
 * @param {"eager"|"lazy"} mode - Composition mode.
 * @param {"live"|"async"} runtime - Runtime.
 * @param {boolean} preload - Load the target before the host reads the reference.
 * @param {object[]} rules - Permission rules.
 * @returns {Promise<string>} The answer.
 */
async function resumed(mode, runtime, preload, rules) {
	const api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { policy: "allow", rules } });
	try {
		await api.runner.call(() => 1);
		await api.alpha.later(() => 1);
		if (preload) await api.vault.get();
		const ref = api.vault.get;
		const fn = await api.alpha.later(ref);
		return await api.runner.call(fn);
	} finally {
		await api.shutdown();
	}
}

describe.each(["live", "async"])("a host-read reference called by resumed code that no call accounts for > %s", (runtime) => {
	describe.each([false, true])("target loaded before the host's read: %s", (preload) => {
		it.each(Object.keys(RULES).filter((name) => name !== "deny wtop"))("%s: eager and lazy answer the same", async (ruleSet) => {
			const eager = await resumed("eager", runtime, preload, RULES[ruleSet]);
			const lazy = await resumed("lazy", runtime, preload, RULES[ruleSet]);
			expect(lazy).toBe(eager);
		});
	});
});
