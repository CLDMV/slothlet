/**
 * @fileoverview A member at the api root is checked against the rules on read whether or not it is enumerable (#1484).
 *
 * @description
 * The host defines an enumerable and a non-enumerable data member, and an enumerable and a non-enumerable accessor, at the
 * root of the api. A module reads each through `self`, through a run and through a scope, under a deny on the member, a
 * deny on the reading leaf, a deny on everything, and a deny-by-default policy with no rules. The non-enumerable member
 * answers as the enumerable one does in every case. Eager and lazy, async and live.
 * @module tests/vitests/suites/permissions/root-nonenumerable-read
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_root_members/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

const SHAPES = {
	"deny on the member": {
		policy: "allow",
		rules: ["shown", "hidden", "shownGet", "hiddenGet"].map((target) => ({ caller: "reader.**", target, effect: "deny" }))
	},
	"deny on the caller leaf": { policy: "allow", rules: [{ caller: "reader.read", target: "**", effect: "deny" }] },
	"deny on everything": { policy: "allow", rules: [{ caller: "reader.**", target: "**", effect: "deny" }] },
	"deny by default": { policy: "deny", rules: [] },
	"no rules": { policy: "allow", rules: [] }
};

const PAIRS = [
	["data", "shown", "hidden"],
	["accessor", "shownGet", "hiddenGet"]
];

describe.each(CONFIGS)("a member at the api root is read under the rules whether or not it lists ($mode, $runtime)", (config) => {
	let api;

	afterEach(async () => {
		if (api) await api.slothlet.shutdown();
		api = null;
	});

	/**
	 * Build an instance and define the root members on it as the host.
	 * @param {object} permissions - The permissions config.
	 * @returns {Promise<object>} The api.
	 */
	const build = async (permissions) => {
		api = await slothlet({ base: BASE, ...config, silent: true, permissions: { mode: "on", ...permissions } });
		await api.reader;
		for (const [kind, shown, hidden] of PAIRS) {
			for (const [name, enumerable] of [
				[shown, true],
				[hidden, false]
			]) {
				if (kind === "data") Object.defineProperty(api, name, { value: "S", enumerable, configurable: true });
				else
					Object.defineProperty(api, name, {
						get: () => {
							globalThis.__rootGetHits = { ...globalThis.__rootGetHits, [name]: (globalThis.__rootGetHits?.[name] ?? 0) + 1 };
							return "G";
						},
						enumerable,
						configurable: true
					});
			}
		}
		return api;
	};

	const ROUTES = {
		"through self": (name) => api.reader.read(name),
		"through a run": (name) => api.slothlet.context.run({}, () => api.reader.read(name)),
		"through a scope": (name) => api.slothlet.context.scope({ context: {}, isolation: "full", fn: () => api.reader.read(name) })
	};

	describe.each(Object.entries(SHAPES))("%s", (shapeName, permissions) => {
		describe.each(Object.entries(ROUTES))("%s", (routeName, route) => {
			it.each(PAIRS)("a non-enumerable %s member answers as the enumerable one does", async (kind, shown, hidden) => {
				await build(permissions);
				globalThis.__rootGetHits = {};
				const expected = await route(shown);
				expect(await route(hidden), `${kind} ${hidden}`).toEqual(expected);
				// The getter of a member runs as often when it does not list as when it does.
				expect(globalThis.__rootGetHits[hidden] ?? 0, `${kind} ${hidden} getter runs`).toEqual(globalThis.__rootGetHits[shown] ?? 0);
				if (shapeName !== "no rules") expect(expected).toEqual("PERMISSION_DENIED");
				else expect(expected).toEqual(kind === "data" ? "S" : "G");
			});
		});
	});
});
