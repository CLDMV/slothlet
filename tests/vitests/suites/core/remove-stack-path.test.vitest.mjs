/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/remove-stack-path.test.vitest.mjs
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
 * @fileoverview Removing a module by its path and ID, and by its path alone, leaves what the remaining adds and the host's
 * writes leave, and the host's writes on a node stay when the module that first made the node is removed but another
 * module still holds it (#1446, #1449).
 *
 * @description
 * See tests/vitests/setup/remove-stack-harness.mjs for how a row reads: each row removes modules in order, and after each
 * removal compares the api with a twin that makes only the steps the removal leaves standing. A name ending in `*` is
 * removed by its path and ID, `remove("tree.first", id)`. A step with `before` is made right before that module is removed.
 * The writes in the last group are made on `cns` after the host deleted it, so the first add that brings it takes an empty key.
 *
 * @module tests/vitests/suites/core/remove-stack-path
 */

import { describe, expect } from "vitest";
import { useFixtures, forEachConfig, add, addInline, setMember, assignCns, value } from "../../setup/remove-stack-harness.mjs";

useFixtures("remove-stack-path");

/** A step in which the host deletes `tree.first.cns`. */
const deleteCns = {
	run: (api) => {
		expect(delete api.tree.first.cns).toBe(true);
	}
};

forEachConfig(({ name, row }) => {
	describe(`removing by path and ID takes off only what the module put there (#1446) - ${name}`, () => {
		row("2b: M m1, R m2 ns", [add("m1", "a1", "merge"), add("m2", "n2", "replace")], ["m1", "m2*"]);
		row("2d: R m1 ns, M m2", [add("m1", "n1", "replace"), add("m2", "a2", "merge")], ["m2", "m1*"]);
		row("2e: the host sets x1, R m1, R m2", [setMember("x1", "v"), add("m1", "a1", "replace"), add("m2", "a2", "replace")], ["m1", "m2*"]);
		row("2f: M m1, M m2, R m3", [add("m1", "a1", "merge"), add("m2", "a2", "merge"), add("m3", "a3", "replace")], ["m1", "m3*"]);
		row(
			"2m: M m1, R m2, the host deletes y",
			[
				add("m1", "a1", "merge"),
				add("m2", "a2", "replace"),
				{
					before: "m1",
					run: (api) => {
						delete api.tree.first.cns.y;
					}
				}
			],
			["m2", "m1*"],
			{ lazy: "skip" }
		);
	});

	describe(`a module that merge-replaces over the base leaves it back when removed by path and ID (#1446) - ${name}`, () => {
		row("2h: MR m1", [add("m1", "a1", "merge-replace")], ["m1*"]);
		row("2i: MR m1 inline, MR m2", [addInline("m1", "merge-replace", "i1"), add("m2", "a2", "merge-replace")], ["m1*"]);
		row("2j: M m1, MR m2", [add("m1", "a1", "merge"), add("m2", "a2", "merge-replace")], ["m1*", "m2"]);
	});

	describe(`a lazy node that has not loaded is loaded for the removal by path and ID (#1446) - ${name}`, () => {
		row("2k: M m1, R m2 ns", [add("m1", "f1", "merge"), add("m2", "n2", "replace")], ["m1*"], { lazy: "only" });
		row("2l: M m1, M m2", [add("m1", "a1", "merge"), add("m2", "a2", "merge")], ["m2*", "m1"], { lazy: "only" });
	});

	describe(`a node the host set over a module's node, removed by path and ID (#1446) - ${name}`, () => {
		row("1g: the host sets y, M m1", [setMember("y", "v"), add("m1", "a1", "merge")], ["m1*"]);
		row("2o: M m1 full, the host sets cns", [add("m1", "f1", "merge"), assignCns("v")], ["m1*"]);
		row("4d: the host sets cns, MR m1", [assignCns("v"), add("m1", "a1", "merge-replace")], ["m1"]);
	});

	describe(`a host write on a node stays when the first module that made it leaves and another holds it (#1446) - ${name}`, () => {
		// m1 brings `cns` where the host deleted it, so its value took an empty key; m2 joins it. The host's write was made on
		// m1's node, and the node is still the api's, so the write stays (C2). No plain-JS twin makes a write before the node it
		// is made on exists, so the twin makes m2 and then the write, and the members are compared without their order.
		const stack = (first, second, writeOf) => [deleteCns, add("m1", "a1", first), value("hostKey", "h", writeOf), add("m2", "a2", second)];
		for (const order of [["m1"], ["m1*"]])
			row("m1 merge, the host writes, m2 merge", stack("merge", "merge"), order, {
				sortKeys: true,
				twinSteps: [deleteCns, add("m2", "a2", "merge"), value("hostKey", "h")]
			});
		// A module that replaced does not leave its writes behind: they were made on its value.
		for (const order of [["m1"], ["m1*"]]) row("m1 replace, the host writes, m2 merge", stack("replace", "merge", "m1"), order);
		// m2 replaced what m1 brought (a merge-replace one level below its mount does the same), so the write was made on a node
		// that is hidden, and goes with m1.
		for (const second of ["replace", "merge-replace"])
			for (const order of [["m1"], ["m1*"]]) row(`m1 merge, the host writes, m2 ${second}`, stack("merge", second, "m1"), order);
	});
});
