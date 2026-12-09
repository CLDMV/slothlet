/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/caller-root-member-reads.test.vitest.mjs
 *	@Date: 2026-12-09T07:29:30-08:00 (1796830170)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T08:25:07-08:00 (1796833507)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
/**
 * @fileoverview A module's reads of the members an api holds at its top level.
 *
 * @description
 * A module reads a top-level member of the api it was handed, or of the root it reads through `self`, inside its own call, and
 * what it reads is judged as that module's read: the host's later call through what the module returned, a listing of the api, a
 * descriptor's value, a frozen root, another instance's members and a helper no module imports any more. Each row states one
 * answer for eager and for lazy, on both runtimes, with the node unloaded, loaded, or only its parent loaded.
 *
 * @module tests/vitests/suites/permissions/caller-root-member-reads
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
import slothlet from "@cldmv/slothlet";
import { helperFn } from "../../../../api_tests/api_test_helper_importers/lib/helper.mjs";
import { table, twoInstances, useGlobalCleanup, countDenied, deny, settle, DENIED } from "../../fixtures/caller-rows/foreign-table.mjs";

useGlobalCleanup();

/* ------------------------------------------------------------------------------------------------------------------ */
/* Reads through a handed api                                                                                             */
/* ------------------------------------------------------------------------------------------------------------------ */

table("a module's own call reads a top-level member through the host's api", [
	{
		title: "a denied module's own call awaits a value node read through a handed api",
		rules: "values",
		run: (api) => api.alpha.rootread(api, "tprim"),
		answer: DENIED
	},
	{
		title:
			"a denied module's async call returns a top-level folder it read through the host's api; the host awaits it and calls through it",
		rules: "vault",
		run: async (api) => {
			const taken = await api.alpha.rootread(api, "vault");
			return await taken.get();
		},
		answer: DENIED
	},
	{
		title: "a denied module's own call returns a top-level folder of the host's api; the host calls through it",
		rules: "vault",
		cells: ["U", "L"],
		run: async (api) => await (await api.alpha.top(api, "vault")).get(),
		answer: DENIED
	},
	{
		title: "a denied module's read of a top-level folder of the host's api is not the host's own read",
		rules: "vault",
		cells: ["U"],
		run: async (api) => (await api.alpha.top(api, "vault")) === api.vault,
		answer: "false"
	},
	{
		title: "a denied module's own call returns a nested folder of the host's api; the host calls through it",
		rules: "vault",
		cells: ["U", "P"],
		run: async (api) => await (await api.alpha.top(api, "ns.vault")).get(),
		answer: DENIED
	},
	{
		title: "a denied module's own call returns the value of a top-level member's descriptor; the host calls through it",
		rules: "vault",
		cells: ["U"],
		run: async (api) => await (await api.alpha.descof(api, "vault")).get(),
		answer: DENIED
	},
	...["values", "spread"].map((how) => ({
		title: `a denied module's own call returns a top-level folder from a listing of the host's api (${how}); the host calls through it`,
		rules: "vault",
		cells: ["U", "L"],
		run: async (api) => await (await api.alpha.listed(api, how, "vault")).get(),
		answer: DENIED
	})),
	{
		title: "a module no rule restricts returns a top-level folder of the host's api; the host calls through it",
		rules: "vault",
		cells: ["U"],
		run: async (api) => await (await api.beta.take(api, "vault")).get(),
		answer: "SECRET"
	}
]);

table("a module's own call reads a top-level member through self", [
	{
		title: "a denied module's own call returns a top-level folder it read through self; the host calls through it",
		rules: "vault",
		cells: ["U"],
		run: async (api) => await (await api.alpha.hold("vault")).ref.get(),
		answer: DENIED
	},
	{
		title: "a closure of a module reads a folder it may not use through self and uses nothing of it",
		rules: "vault",
		cells: ["U"],
		run: async (api) => `${await countDenied(api, () => api.alpha.selfread("ns"))}`,
		answer: "0"
	}
]);

table("a module's read of a top-level member through the host's api, judged by a rule with a condition", [
	{
		title: "a rule with a condition that holds for its first evaluations is allowed through a reference a module took, once",
		rules: () => {
			let seen = 0;
			return [{ caller: "alpha.**", target: "vault.**", effect: "allow", condition: () => ++seen <= 2 }];
		},
		permissions: { policy: "deny" },
		cells: ["U"],
		run: async (api) => await (await api.alpha.top(api, "vault.get"))(),
		answer: "SECRET"
	}
]);

/* ------------------------------------------------------------------------------------------------------------------ */
/* A frozen root                                                                                                          */
/* ------------------------------------------------------------------------------------------------------------------ */

table("the host freezes the api and a module reads a top-level member", [
	{
		title: "after the freeze, a denied module's read of a top-level folder through the handed api is refused",
		rules: "vault",
		cells: ["U", "L", "P"],
		run: async (api) => {
			await api.alpha.own("await", 1);
			Object.freeze(api);
			return await (await api.alpha.top(api, "vault")).get();
		},
		answer: DENIED
	},
	{
		title: "after the freeze, a module no rule restricts gets the host's value of a top-level folder through the handed api",
		rules: "vault",
		cells: ["U", "L", "P"],
		run: async (api) => {
			await api.beta.whatever(1);
			Object.freeze(api);
			return await (await api.beta.take(api, "vault")).get();
		},
		answer: "SECRET"
	},
	{
		title: "after the freeze, a denied module is refused a top-level folder it reads through self",
		rules: "vault",
		cells: ["U", "L", "P"],
		run: async (api) => {
			await api.alpha.own("await", 1);
			Object.freeze(api);
			return await (await api.alpha.hold("vault")).ref.get();
		},
		answer: DENIED
	},
	{
		title: "with permissions off, a module's read of a top-level folder through the handed api after the freeze is the host's value",
		cells: ["U", "L", "P"],
		permissions: false,
		run: async (api) => {
			await api.alpha.own("await", 1);
			Object.freeze(api);
			return await (await api.alpha.top(api, "vault")).get();
		},
		answer: "SECRET"
	}
]);

/* ------------------------------------------------------------------------------------------------------------------ */
/* Another instance                                                                                                       */
/* ------------------------------------------------------------------------------------------------------------------ */

describe.each(["live", "async"])(
	"a module of one instance reads another instance's top-level members, which deny that module > %s",
	(runtime) => {
		const ROWS = [
			{
				title: "the module's own call awaits the other instance's value node",
				run: (a, b) => a.alpha.own("atawait", b, "tprim"),
				answers: { eager: "7", lazy: "7" }
			},
			{
				title: "the module's own call reads a member of the other instance's folder",
				run: (a, b) => a.alpha.own("atawait", b, "vault.setting"),
				answers: { eager: "VAL", lazy: "VAL" }
			},
			{
				title: "the module's own call calls a function of the other instance's folder",
				run: (a, b) => a.alpha.own("atcall", b, "vault.get"),
				answers: { eager: DENIED, lazy: DENIED }
			},
			{
				title: "the module hands back a function of the other instance's folder and the host calls it",
				run: async (a, b) => await (await a.alpha.top(b, "vault.get"))(),
				answers: { eager: DENIED, lazy: DENIED }
			}
		];
		for (const row of ROWS) {
			describe(row.title, () => {
				it.each(["eager", "lazy"])("%s", async (mode) => {
					expect(await twoInstances(runtime, mode, row.run)).toBe(row.answers[mode]);
				});
			});
		}
	}
);

/* ------------------------------------------------------------------------------------------------------------------ */
/* A helper shared by modules                                                                                              */
/* ------------------------------------------------------------------------------------------------------------------ */

const HELPER_BASE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_helper_importers/api");

describe.each(["live", "async"])(
	"a helper's function, imported by two modules, reads through a handed api and is called by the host > %s",
	(runtime) => {
		/**
		 * Build an instance, remove the modules, and call the helper's function with the api.
		 * @param {"eager"|"lazy"} mode - Composition mode.
		 * @param {object|false} permissions - The permissions config, or false for none.
		 * @param {string[]} removed - The modules to remove before the call.
		 * @returns {Promise<string>} The answer.
		 */
		const callAfterRemoving = async (mode, permissions, removed) => {
			const api = await slothlet({
				base: HELPER_BASE,
				mode,
				runtime,
				silent: true,
				...(permissions === false ? {} : { permissions })
			});
			try {
				for (const name of removed) await api.slothlet.api.remove(name);
				return await settle(() => helperFn(api));
			} finally {
				await api.shutdown();
			}
		};
		const RULES = { policy: "allow", rules: deny("m1.**", "vault.**") };
		describe.each(["eager", "lazy"])("%s", (mode) => {
			it("one importer removed, the other not restricted: the call is allowed", async () => {
				expect(await callAfterRemoving(mode, RULES, ["m1"])).toBe("SECRET");
			});
			it("every importer removed: the call is refused", async () => {
				expect(await callAfterRemoving(mode, { policy: "allow", rules: [] }, ["m1", "m2"])).toBe(DENIED);
			});
			it("every importer removed, with permissions off: the call is not refused", async () => {
				expect(await callAfterRemoving(mode, false, ["m1", "m2"])).toBe("SECRET");
			});
		});
	}
);
