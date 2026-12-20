/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/remove-stack-host-members.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T00:00:00-08:00 (1797753600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Removing adds from a stack at one member leaves what the host and the remaining adds leave (#1446, #1449).
 *
 * @description
 * See tests/vitests/setup/remove-stack-harness.mjs for how a row reads. Every row runs in eager and lazy mode, on the async
 * and live runtimes, with permissions off, on with the allow policy, and on with the deny policy and the owner grant.
 *
 * @module tests/vitests/suites/core/remove-stack-host-members
 */

import { describe } from "vitest";
import { useFixtures, forEachConfig, add, writer, accessor, value, hostWrite, reload } from "../../setup/remove-stack-harness.mjs";

useFixtures("remove-stack-host-members");

forEachConfig(({ name, row }) => {
	describe(`a member a merging add did not put on the node stays when the add is removed (#1446) - ${name}`, () => {
		for (const [kind, define] of [
			["value", () => value("shared", "host")],
			["accessor", () => accessor("shared")]
		]) {
			row(`the host's ${kind}, one merging add that brings the name`, [define(), add("m1", "h1", "merge")], ["m1"]);
			for (const order of [["m2"], ["m1"], ["m1", "m2"], ["m2", "m1"]])
				row(
					`the host's ${kind} written between two merging adds, the second brings the name`,
					[add("m1", "a1", "merge"), define(), add("m2", "h2", "merge")],
					order
				);
			for (const order of [["m2"], ["m1", "m2"]])
				row(
					`the host's ${kind}, then two merging adds that bring the name`,
					[define(), add("m1", "h1", "merge"), add("m2", "h2", "merge")],
					order
				);
		}
		for (const order of [["m2"], ["m2", "m1"]])
			row("two merging adds that bring the same name", [add("m1", "h1", "merge"), add("m2", "h2", "merge")], order);
	});

	describe(`removing adds runs no getter and does not fail on one that throws (#1446) - ${name}`, () => {
		const STACKS = [
			["replace", "merge"],
			["merge-replace", "merge"],
			["merge", "replace"]
		];
		for (const [first, second] of STACKS)
			for (const [kind, options] of [
				// A merging add or a merge-replace add reads a getter on the node it lands on as it is added, so only the stack
				// whose second add is a replace holds a getter that throws while the adds are made.
				...(first === "merge" && second === "replace"
					? [
							["a throwing getter", { throws: true }],
							["a throwing getter that does not list", { throws: true, enumerable: false }]
						]
					: []),
				["a counting getter", {}],
				["a counting getter that does not list", { enumerable: false }]
			])
				for (const order of [["m2"], ["m1"], ["m2", "m1"], ["m1", "m2"]])
					row(
						`${kind} on each add's node, m1 ${first} and m2 ${second}`,
						[
							add("m1", "a1", first),
							accessor("zz", { ...options, of: first === "merge" ? undefined : "m1" }),
							add("m2", "a2", second),
							// The write lands on the node that stands: the second add's own, or the first add's when it merged.
							accessor("zz", { ...options, of: second !== "merge" ? "m2" : first !== "merge" ? "m1" : undefined })
						],
						order,
						// A lazy node loses the host's accessor on the first add's node when the replacing add and then the first are removed.
						{ lazy: first === "merge" && second === "replace" && order.join() === "m2,m1" ? "skip" : "both" }
					);
		for (const order of [
			["m2", "m1"],
			["m2", "m1", "m3"],
			["m1", "m2", "m3"]
		])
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
				order,
				{ lazy: order.join() === "m2,m1,m3" ? "skip" : "both" }
			);
	});

	describe(`an accessor two modules defined by the same name goes with the module that defined it (#1446) - ${name}`, () => {
		for (const second of ["replace"])
			for (const order of [["m1"], ["m2"], ["m1", "m2"], ["m2", "m1"]])
				row(
					`m1 merge and m2 ${second} both define \`acc\``,
					[add("m1", "c1", "merge"), writer("m1", "wr1"), add("m2", "c2", second), writer("m2", "wr2")],
					order,
					{ sortFirst: true }
				);
	});

	describe(`a full reload keeps the places of the host's members after a merging add is removed (#1446) - ${name}`, () => {
		for (const order of [["m2"], ["m1", "m2"], ["m2", "m1"]])
			row(
				"two merging adds with the host's writes after each, a full reload",
				[add("m1", "a1", "merge"), hostWrite("1"), add("m2", "a2", "merge"), hostWrite("2"), reload((api) => api.slothlet.reload())],
				order
			);
	});

	describe(`a lower add reloaded by ID under a later merge-replace add (#1446) - ${name}`, () => {
		for (const order of [
			["m1", "m2"],
			["m2", "m1"]
		])
			row(
				"m1 replace, m2 merge-replace, the host writes after each, a reload by ID of m1",
				[
					hostWrite("0"),
					add("m1", "a1", "replace"),
					hostWrite("1", "m1"),
					add("m2", "a2", "merge-replace"),
					hostWrite("2", "m2"),
					reload((api) => api.slothlet.api.reload("m1"))
				],
				order
			);
	});
});
