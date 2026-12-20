/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/remove-stack-matrix.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T11:01:22-08:00 (1797793282)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The shapes of removals from a stack at one member that a generated check of two to four adds found wrong
 * on the head of the stacked-adds change, one smallest shape each (#1446, #1449).
 *
 * @description
 * Each row reads the api after every removal against a twin that makes only the adds and writes the removal leaves
 * standing (see tests/vitests/setup/remove-stack-harness.mjs). `M`, `MR` and `R` are the collision modes `merge`,
 * `merge-replace` and `replace`; a name ending in `*` is removed by its path and ID.
 *
 * - 1: a value the host wrote at a name a removed module brought stays (1a, 1c, 1d, 1e).
 * - 2: removing by path and ID takes off only what the module put there (2a, 2c).
 * - 3: the base function stays after namespace modules come and go (3a, 3b).
 * - 4: a value the host set over a module's node goes with that node (4a).
 * - 5: the owner of a member after a removal is the last add that brought it (5a).
 * - 6: a merge-replace add that brings only a function leaves no member of a removed module's node (6a).
 * - 7: a value the host wrote over a member stays with the node it was written on (7a).
 * - 9: what a module's code wrote does not come back through a full reload and the removals (9a).
 * - 11: a lazy node answers as the adds leave it after a removal and a full reload (11a).
 *
 * Every row runs in eager and lazy mode, on the async and live runtimes, with permissions off, on with the allow policy, and
 * on with the deny policy and the owner grant.
 *
 * @module tests/vitests/suites/core/remove-stack-matrix
 */

import { describe } from "vitest";
import { useFixtures, forEachConfig, add, addInline, writer, setMember, assignCns, reload } from "../../setup/remove-stack-harness.mjs";

useFixtures("remove-stack-matrix");

forEachConfig(({ name, row }) => {
	describe(`a value the host wrote at a name a removed module brought stays (#1446) - ${name}`, () => {
		row("1a: M m1, M m2, the host sets y1", [add("m1", "a1", "merge"), add("m2", "a2", "merge"), setMember("y1", "v")], ["m1"]);
		row(
			"1c: M m1, R m2, the host sets y1 on m2's node",
			[add("m1", "a1", "merge"), add("m2", "a2", "replace"), setMember("y1", "v", "m2")],
			["m1"]
		);
		row("1d: M m1, the host sets y1", [add("m1", "a1", "merge"), setMember("y1", "v")], ["m1"]);
		row("1e: the host sets s, M m1 brings s", [setMember("s", "v"), add("m1", "f1", "merge")], ["m1"]);
	});

	describe(`removing by path and ID takes off only what the module put there (#1446) - ${name}`, () => {
		row("2a: R m1, R m2 ns", [add("m1", "a1", "replace"), add("m2", "n2", "replace")], ["m1", "m2*"]);
		row("2c: R m1 full, R m2 ns", [add("m1", "f1", "replace"), add("m2", "n2", "replace")], ["m1", "m2*"]);
	});

	describe(`the base function stays after namespace modules come and go (#1446) - ${name}`, () => {
		row("3a: M m1 ns, R m2 ns", [add("m1", "n1", "merge"), add("m2", "n2", "replace")], ["m2"]);
		row("3b: R m1 ns, M m2 ns", [add("m1", "n1", "replace"), add("m2", "n2", "merge")], ["m1"]);
	});

	describe(`a value the host set over a module's node goes with that node (#1446) - ${name}`, () => {
		row("4a: R m1, the host sets cns", [add("m1", "a1", "replace"), assignCns("v", "m1")], ["m1"]);
	});

	describe(`the owner of a member after a removal is the last add that brought it (#1446) - ${name}`, () => {
		row("5a: R m1, M m2 full, M m3 full", [add("m1", "a1", "replace"), add("m2", "f2", "merge"), add("m3", "f3", "merge")], ["m3"]);
	});

	describe(`a merge-replace add that brings only a function leaves no member of a removed node (#1446) - ${name}`, () => {
		row("6a: R m1 ns, MR m2 inline", [add("m1", "n1", "replace"), addInline("m2", "merge-replace", "i2")], ["m1"]);
	});

	describe(`a value the host wrote over a member stays with the node it was written on (#1446) - ${name}`, () => {
		row(
			"7a: MR m1, MR m2, the host sets y",
			[add("m1", "a1", "merge-replace"), add("m2", "a2", "merge-replace"), setMember("y", "v", "m2")],
			["m2"]
		);
	});

	describe(`what a module's code wrote does not come back through a full reload (#1446) - ${name}`, () => {
		row(
			"9a: M m1 writes, R m2, a full reload",
			[add("m1", "c1", "merge"), writer("m1", "wr1"), add("m2", "a2", "replace"), reload((api) => api.slothlet.reload())],
			["m1", "m2"]
		);
	});

	describe(`a node answers as the adds leave it after a removal and a full reload (#1446) - ${name}`, () => {
		row(
			"11a: M m1, R m2, a full reload",
			[add("m1", "a1", "merge"), add("m2", "a2", "replace"), reload((api) => api.slothlet.reload())],
			["m1"]
		);
	});
});
