/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-member-array-accessor.test.vitest.mjs
 *	@Date: 2026-12-12T10:50:42-08:00 (1797101442)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T10:50:42-08:00 (1797101442)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A getter or setter a run defined on an array is described as it is defined, as on a plain array (#1404).
 * @description
 * A run defines an accessor on an array, under a named member, at an index that held a value and at one past the end, and
 * reads the member's descriptor. As on a plain array, `Object.getOwnPropertyDescriptor` answers the getter and the setter
 * (the one given, or none), the member reads through the getter, and an accessor defined over an index can be turned back
 * into a data member. Each row makes the steps on a plain twin and through one writer (the run's view, a module's `self`, a
 * node a module kept, the host through `api`, a node the host kept) in one kind of run, eager and lazy, async and live.
 * After a full run the instance holds what it held; a partial run and a call outside any run are the controls.
 *
 * Fixture: `api_tests/api_test_run_member_definitions`, and `api_test_run_write_copies_extra` as the module the run mounts.
 * @module tests/vitests/suites/run/run-member-array-accessor
 */

import { ALL_RUNS, ALL_WRITERS, describeScenarios } from "../../setup/run-member-definitions.mjs";

const LIST = [
	{ name: "list", key: "last" },
	{ name: "list", key: "1" },
	{ name: "list", key: "5" }
];

describeScenarios("an accessor the run defined on an array", [
	{
		name: "is described as defined, with a getter and a setter",
		targets: LIST,
		writers: ALL_WRITERS,
		runs: ALL_RUNS,
		script: async (writer, ctx, target) => {
			const steps = {};
			steps.define = await writer.define(target.name, target.key, {
				get() {
					return 11;
				},
				set() {},
				enumerable: true,
				configurable: true
			});
			await ctx.mount();
			steps.member = await writer.look(target.name, target.key);
			steps.length = await writer.look(target.name, "length");
			return steps;
		}
	},
	{
		name: "is described as defined, with only a getter or only a setter",
		targets: [
			{ name: "list", key: "g" },
			{ name: "list", key: "t" }
		],
		writers: ["view", "self", "host"],
		runs: ["plain", "treeAfter", "nested", "outside"],
		script: async (writer, ctx, target) => {
			const steps = {};
			const accessor =
				target.key === "g"
					? {
							get() {
								return 12;
							},
							enumerable: false,
							configurable: true
						}
					: { set() {}, enumerable: true, configurable: true };
			steps.define = await writer.define(target.name, target.key, accessor);
			await ctx.mount();
			steps.member = await writer.look(target.name, target.key);
			return steps;
		}
	},
	{
		name: "defined over an index becomes a data member again when it is defined as one",
		targets: [{ name: "list", key: "1" }],
		writers: ["view", "self", "host"],
		runs: ["plain", "treeAfter", "nested", "outside"],
		script: async (writer, ctx, target) => {
			const steps = {};
			steps.toAccessor = await writer.define(target.name, target.key, {
				get() {
					return 11;
				},
				enumerable: true,
				configurable: true
			});
			await ctx.mount();
			steps.accessor = await writer.look(target.name, target.key);
			steps.toData = await writer.define(target.name, target.key, { value: 9, writable: true, enumerable: true, configurable: true });
			steps.data = await writer.look(target.name, target.key);
			return steps;
		}
	}
]);
