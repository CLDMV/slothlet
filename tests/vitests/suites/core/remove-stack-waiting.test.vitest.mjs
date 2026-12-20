/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/remove-stack-waiting.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T11:01:23-08:00 (1797793283)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What a removal from a stack at one member still gets wrong: a host value over a member a replacing add brings, a host delete through a full reload, a removed module's function after a reload, and writes on a node a merge-replace add covers (#1446, #1449).
 *
 * @description
 * See tests/vitests/setup/remove-stack-harness.mjs for how a row reads. Every row runs in eager and lazy mode, on the async
 * and live runtimes, with permissions off, on with the allow policy, and on with the deny policy and the owner grant.
 *
 * @module tests/vitests/suites/core/remove-stack-waiting
 */

import { describe } from "vitest";
import { useFixtures, forEachConfig, add, accessor, reload, settle } from "../../setup/remove-stack-harness.mjs";

useFixtures("remove-stack-waiting");

forEachConfig(({ name, row }) => {
	describe(`a value the host wrote over a member stays when a replacing add that brings the name is removed (#1446) - ${name}`, () => {
		for (const mode of ["replace", "merge-replace"])
			row(
				`the host's string over cns, m1 ${mode} brings cns`,
				[
					{
						run: (api) => {
							api.tree.first.cns = "plain";
						}
					},
					add("m1", "a1", mode)
				],
				["m1"]
			);
	});

	describe(`a member the host deleted stays deleted through a replacing add, a reload and the removal (#1446) - ${name}`, () => {
		for (const [label, run] of [
			["no reload", null],
			["a reload by path", (api) => api.slothlet.api.reload("tree.first")],
			["a full reload", (api) => api.slothlet.reload()]
		])
			row(
				`the host deleted deep, m1 replaces, ${label}`,
				[
					{
						run: async (api) => {
							delete api.tree.first.deep;
							await settle(api);
						}
					},
					add("m1", "a1", "replace"),
					...(run === null ? [] : [reload(run)])
				],
				["m1"]
			);
	});

	describe(`a removed module's function does not stay after a reload (#1446) - ${name}`, () => {
		const two = [add("m1", "a1", "merge"), add("m2", "a2", "merge")];
		for (const order of [
			["m1", "m2"],
			["m2", "m1"]
		])
			row("two merging adds, a reload by path", [...two, reload((api) => api.slothlet.api.reload("tree.first"))], order, {
				finalOnly: true
			});
		for (const order of [["m1"], ["m1", "m2"]])
			row("two merging adds, a reload by ID of m1", [...two, reload((api) => api.slothlet.api.reload("m1"))], order, { finalOnly: true });
	});

	describe(`getters on a node a later merge-replace add covers are not run, and the writes come back with it (#1446) - ${name}`, () => {
		const first = "merge";
		const second = "merge-replace";
		for (const [kind, options] of [
			["a counting getter", {}],
			["a counting getter that does not list", { enumerable: false }]
		])
			for (const order of [["m2"], ["m1"], ["m2", "m1"], ["m1", "m2"]])
				row(
					`${kind} on each add's node, m1 ${first} and m2 ${second}`,
					[add("m1", "a1", first), accessor("zz", options), add("m2", "a2", second), accessor("zz", { ...options, of: "m2" })],
					order
				);
	});

	describe(`a lazy node keeps the host's accessor on the first add's node when the replacing add and then the first are removed (#1446) - ${name}`, () => {
		for (const [kind, options] of [
			["a counting getter", {}],
			["a counting getter that does not list", { enumerable: false }],
			["a throwing getter", { throws: true }]
		])
			row(
				`${kind} on each add's node, m1 merge and m2 replace`,
				[add("m1", "a1", "merge"), accessor("zz", options), add("m2", "a2", "replace"), accessor("zz", { ...options, of: "m2" })],
				["m2", "m1"],
				{ lazy: "only" }
			);
		row(
			"host getters on a stack of three, merge, replace and merge",
			[
				accessor("g0"),
				add("m1", "a1", "merge"),
				accessor("g1"),
				add("m2", "a2", "replace"),
				accessor("g2", { of: "m2" }),
				add("m3", "a3", "merge"),
				accessor("g3", { enumerable: false, of: "m2" })
			],
			["m2", "m1", "m3"],
			{ lazy: "only" }
		);
	});
});
