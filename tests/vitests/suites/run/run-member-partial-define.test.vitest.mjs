/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-member-partial-define.test.vitest.mjs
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
 * @fileoverview A definition that names only some attributes keeps the rest of the member in a run, as it does on a plain
 * value (#1378).
 * @description
 * A run defines a member with a partial descriptor (`{ writable: false }`, `{ value: 2 }`, `{ enumerable: false }`,
 * `{ configurable: false }`, `{}`) on a data member or an accessor of an object, a class instance, a function or an array,
 * on a symbol-keyed member, from a data member to an accessor and back, on a member that is itself a node (what it reads
 * and what is written below it stay), and on a member the run added to the root or to a folder itself. As on a plain value,
 * what the descriptor leaves out is what the member had. Each row makes the steps on a plain twin and through one writer
 * (the run's view, a module's `self`, a node a module kept, the host through `api`, a node the host kept) in one kind of
 * run, eager and lazy, async and live. After a full run the instance holds what it held; a partial run and a call outside
 * any run are the controls.
 *
 * Fixture: `api_tests/api_test_run_member_definitions`, and `api_test_run_write_copies_extra` as the module the run mounts.
 * @module tests/vitests/suites/run/run-member-partial-define
 */

import { ALL_RUNS, ALL_WRITERS, DATA_SHAPES, describeScenarios } from "../../setup/run-member-definitions.mjs";

/**
 * Steps for a partial definition: define it, look, assign, look again.
 * @param {string} key - The member.
 * @param {function(): object} descriptor - Makes the descriptor.
 * @returns {function(object, object, object): Promise<object>} The script.
 */
const partial = (key, descriptor) => async (writer, ctx, target) => {
	const steps = {};
	steps.define = await writer.define(target.name, key, descriptor());
	await ctx.mount();
	steps.member = await writer.look(target.name, key);
	steps.assign = await writer.assign(target.name, key, 9);
	steps.after = await writer.look(target.name, key);
	return steps;
};

/**
 * A scenario for one partial definition of a member every data value carries.
 * @param {string} name - The scenario's name.
 * @param {string} key - The member.
 * @param {function(): object} descriptor - Makes the descriptor.
 * @returns {object} The scenario.
 */
const onMember = (name, key, descriptor) => ({
	name,
	targets: DATA_SHAPES.map((shape) => ({ name: shape.name, key })),
	writers: ["view", "self"],
	runs: ALL_RUNS,
	script: partial(key, descriptor)
});

/**
 * The same definition through the writers the rows above leave out, on the object, in a run with and without a tree.
 * @param {string} name - The scenario's name.
 * @param {string} key - The member.
 * @param {function(): object} descriptor - Makes the descriptor.
 * @returns {object} The scenario.
 */
const onObject = (name, key, descriptor) => ({
	name: `${name}, through the other writers`,
	targets: [{ name: "obj", key }],
	writers: ALL_WRITERS.filter((writer) => writer !== "view" && writer !== "self"),
	runs: ["plain", "treeAfter"],
	script: partial(key, descriptor)
});

const CASES = [
	["{ writable: false } on a data member", "x", () => ({ writable: false })],
	["{ value: 2 } on a data member", "x", () => ({ value: 2 })],
	["{ enumerable: false } on a data member", "x", () => ({ enumerable: false })],
	["{ configurable: false } on a data member", "x", () => ({ configurable: false })],
	["{} on a data member", "x", () => ({})],
	["{ enumerable: false } on an accessor", "ax", () => ({ enumerable: false })],
	["{ configurable: false } on an accessor", "ax", () => ({ configurable: false })],
	["{} on an accessor", "ax", () => ({})],
	["{ enumerable: false } on a symbol-keyed member", "sym", () => ({ enumerable: false })],
	["{ writable: false } on a symbol-keyed member", "sym", () => ({ writable: false })]
];

describeScenarios("a partial definition keeps the rest of the member", [
	...CASES.map(([name, key, descriptor]) => onMember(name, key, descriptor)),
	...CASES.slice(0, 7).map(([name, key, descriptor]) => onObject(name, key, descriptor)),
	{
		name: "a data member given a getter takes only its enumerable and configurable",
		targets: DATA_SHAPES.map((shape) => ({ name: shape.name, key: "x" })),
		writers: ["view", "self"],
		runs: ["plain", "treeBefore", "treeAfter", "nested", "outside"],
		script: async (writer, ctx, target) => {
			const steps = {};
			steps.define = await writer.define(target.name, "x", {
				get() {
					return 5;
				}
			});
			await ctx.mount();
			steps.member = await writer.look(target.name, "x");
			steps.assign = await writer.assign(target.name, "x", 9);
			return steps;
		}
	},
	{
		name: "an accessor given a value takes only its enumerable and configurable",
		targets: DATA_SHAPES.map((shape) => ({ name: shape.name, key: "ax" })),
		writers: ["view", "self"],
		runs: ["plain", "treeBefore", "treeAfter", "nested", "outside"],
		script: async (writer, ctx, target) => {
			const steps = {};
			steps.define = await writer.define(target.name, "ax", { value: 3 });
			await ctx.mount();
			steps.member = await writer.look(target.name, "ax");
			steps.assign = await writer.assign(target.name, "ax", 9);
			steps.x = await writer.look(target.name, "x");
			return steps;
		}
	},
	{
		name: "a member that is itself a node reads the same and keeps what was written below it",
		targets: DATA_SHAPES.map((shape) => ({ name: shape.name, key: "inner" })),
		writers: ALL_WRITERS,
		runs: ALL_RUNS,
		script: async (writer, ctx, target) => {
			const steps = {};
			steps.before = await writer.assignIn(target.name, "inner", "y", 2);
			steps.define = await writer.define(target.name, "inner", { enumerable: false });
			await ctx.mount();
			steps.member = await writer.look(target.name, "inner");
			steps.kept = await writer.readIn(target.name, "inner", "y");
			steps.below = await writer.assignIn(target.name, "inner", "y", 3);
			steps.read = await writer.readIn(target.name, "inner", "y");
			steps.after = await writer.look(target.name, "inner");
			return steps;
		},
		keys: (target) => [target.key]
	},
	{
		name: "a member that is itself a node, defined {}, writable false and with a value",
		targets: DATA_SHAPES.map((shape) => ({ name: shape.name, key: "inner" })),
		writers: ["view", "self"],
		runs: ["plain", "treeAfter", "nested", "outside"],
		script: async (writer, ctx, target) => {
			const steps = {};
			steps.empty = await writer.define(target.name, "inner", {});
			steps.afterEmpty = await writer.look(target.name, "inner");
			steps.fixed = await writer.define(target.name, "inner", { writable: false });
			await ctx.mount();
			steps.afterFixed = await writer.look(target.name, "inner");
			steps.assign = await writer.assign(target.name, "inner", 1);
			steps.below = await writer.assignIn(target.name, "inner", "y", 4);
			steps.read = await writer.readIn(target.name, "inner", "y");
			return steps;
		}
	},
	{
		name: "a member the run added to the root or to a folder keeps what its definition leaves out",
		targets: [
			{ name: "root", key: "m" },
			{ name: "ns", key: "m" }
		],
		writers: ["view", "self", "host"],
		runs: ALL_RUNS,
		script: async (writer, ctx, target) => {
			const steps = {};
			steps.assign = await writer.assign(target.name, "m", 1);
			steps.define = await writer.define(target.name, "m", { value: 2 });
			await ctx.mount();
			steps.member = await writer.look(target.name, "m");
			steps.fixed = await writer.define(target.name, "m", { writable: false });
			steps.after = await writer.look(target.name, "m");
			return steps;
		}
	}
]);
