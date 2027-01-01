/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/built-in-data-own-path-2367.test.vitest.mjs
 *	@Date: 2026-12-28T08:58:03-08:00 (1798477083)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:45:30-08:00 (1798825530)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A deny on a module's own path holds for what the module does through `self` and through `api` while it
 * runs, for the built-in data it owns and for a plain member, and never for its own variables: a rule on `data.kit.**`
 * (or on `**`) refuses the module `data/kit` its map and its plain member both ways, while the module changing them
 * through the variables it holds goes through as on next (#2367).
 *
 * Fixture: `api_tests/api_test_brand_write_deny_2367`.
 */
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_brand_write_deny_2367");
const BASE = path.join(FIXTURE, "base");
const ADDED = path.join(FIXTURE, "added-a");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

const RULES = [
	["every caller", [{ caller: "**", target: "data.**:write", effect: "deny" }]],
	["its own caller", [{ caller: "data.kit.**", target: "data.**:write", effect: "deny" }]]
];

describe.each(CONFIGS)("a deny on a module's own path — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Boot the fixture with one rule set, adding the caller module.
	 * @param {Array<object>} rules - The rules.
	 * @returns {Promise<void>}
	 */
	async function load(rules) {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = await slothlet({
			base: BASE,
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", rules }
		});
		await api.slothlet.api.add("a", ADDED, { id: "a" });
		// A lazy run hands out built-in data only once its nodes have loaded; every row runs against a
		// loaded tree, so the rows' writes and reads see the same shapes in both modes.
		await api.data.ready();
	}

	/**
	 * The code a write answers, or null when it was accepted. A write through the stand-in of a node that has not
	 * loaded is a queued call: its answer is a promise that carries the refusal, so one is awaited.
	 * @param {Function} write - The write to attempt.
	 * @returns {Promise<string|null>} The error's code, or null.
	 */
	async function code(write) {
		try {
			const answered = write();
			if (answered instanceof Promise) await answered;
			return null;
		} catch (error) {
			return error?.code ?? error?.name ?? String(error);
		}
	}

	it.each(RULES)("%s: the module is held through self and api and not through its own variables", async (_name, rules) => {
		await load(rules);
		const seen = {};
		const denied = [
			["selfMap", () => api.data.kit.selfMapSet()],
			["selfHeld", () => api.data.kit.selfHeldN()],
			["apiMap", () => api.data.kit.apiMapSet(api)],
			["apiHeld", () => api.data.kit.apiHeldN(api)]
		];
		for (const [name, call] of denied) seen[name] = await code(call);
		seen.selfMapInCall = await code(() => api.a.caller.go(() => api.data.kit.selfMapSet()));
		seen.apiMapInCall = await code(() => api.a.caller.go(() => api.data.kit.apiMapSet(api)));
		expect(seen.selfMap).toBe("PERMISSION_DENIED");
		expect(seen.selfHeld).toBe("PERMISSION_DENIED");
		expect(seen.apiMap).toBe("PERMISSION_DENIED");
		expect(seen.apiHeld).toBe("PERMISSION_DENIED");
		expect(seen.selfMapInCall).toBe("PERMISSION_DENIED");
		expect(seen.apiMapInCall).toBe("PERMISSION_DENIED");
		// The module's own variables are its own: nothing asks, as on next.
		expect(await api.data.kit.mine()).toBe("ok");
		expect(await api.data.kit.ownHeld()).toBe(3);
		expect(api.data.kit.map.has("own")).toBe(true);
	});
});
