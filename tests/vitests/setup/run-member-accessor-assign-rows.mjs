/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/run-member-accessor-assign-rows.mjs
 *	@Date: 2026-12-12T14:38:20-08:00 (1797115100)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-12T14:38:20-08:00 (1797115100)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview An accessor a run defined keeps working when it is assigned to, as on a plain value (#1354).
 * @description
 * A run defines an accessor on an object, a class instance, a function or an array and assigns to it. As on a plain
 * value, the setter runs with the object the assignment was made on as `this`, the member stays an accessor, a getter
 * without a setter refuses the assignment, a setter that throws changes nothing, and a nested run assigning to an
 * accessor the outer run defined runs the setter too. Each row makes the steps on a plain twin and through one writer
 * (the run's view, a module's `self`, a node a module kept, the host through `api`, a node the host kept) in one kind of
 * run, eager and lazy, async and live. After a full run the instance holds what it held; a partial run and a call
 * outside any run are the controls. With the permission system on, a module's assignment is checked as a write: a rule
 * that allows it runs the setter, one that refuses it does not.
 *
 * Fixture: `api_tests/api_test_run_member_definitions`, and `api_test_run_write_copies_extra` as the module the run mounts.
 * @module tests/vitests/setup/run-member-accessor-assign-rows
 */

import { describe, expect, it, afterEach } from "vitest";
import { accessorDesc } from "../../../api_tests/api_test_run_member_definitions/lib/shapes.mjs";
import { ALL_RUNS, ALL_WRITERS, DATA_SHAPES, directWriter, load, openRun, targetOf, writerFor } from "./run-member-definitions.mjs";

const ACCESSOR_TARGETS = [...DATA_SHAPES, { name: "list", key: "1" }];

export const TITLE = "an accessor the run defined";

export const SCENARIOS = [
	{
		name: "runs its setter when it is assigned to",
		targets: ACCESSOR_TARGETS,
		writers: ALL_WRITERS,
		runs: ALL_RUNS,
		script: async (writer, ctx, target) => {
			const log = [];
			const steps = {};
			steps.define = await writer.define(target.name, target.key, accessorDesc(log));
			await ctx.mount();
			steps.assign = await writer.assign(target.name, target.key, 50);
			steps.member = await writer.look(target.name, target.key);
			steps.x = await writer.look(target.name, "x");
			steps.reflect = await writer.reflectSet(target.name, target.key, 60);
			steps.x2 = await writer.look(target.name, "x");
			steps.log = log;
			return steps;
		},
		keys: (target) => [target.key, "x"]
	},
	{
		name: "that has no setter refuses an assignment",
		targets: ACCESSOR_TARGETS,
		writers: ["view", "self", "host"],
		runs: ["plain", "treeAfter", "nested", "outside"],
		script: async (writer, ctx, target) => {
			const steps = {};
			steps.define = await writer.define(target.name, target.key, {
				get() {
					return this.x;
				},
				enumerable: true,
				configurable: true
			});
			await ctx.mount();
			steps.assign = await writer.assign(target.name, target.key, 1);
			steps.reflect = await writer.reflectSet(target.name, target.key, 1);
			steps.member = await writer.look(target.name, target.key);
			steps.x = await writer.look(target.name, "x");
			return steps;
		},
		keys: (target) => [target.key, "x"]
	},
	{
		name: "whose setter throws changes nothing",
		targets: DATA_SHAPES,
		writers: ["view", "self", "host"],
		runs: ["plain", "treeAfter", "nested", "outside"],
		script: async (writer, ctx, target) => {
			const steps = {};
			steps.define = await writer.define(target.name, target.key, {
				get() {
					return this.x;
				},
				set() {
					throw new RangeError("refused");
				},
				enumerable: true,
				configurable: true
			});
			await ctx.mount();
			steps.assign = await writer.assign(target.name, target.key, 1);
			steps.reflect = await writer.reflectSet(target.name, target.key, 1);
			steps.x = await writer.look(target.name, "x");
			return steps;
		},
		keys: (target) => [target.key, "x"]
	},
	{
		name: "the outer run defined runs its setter when a nested run assigns to it",
		outerWrites: true,
		targets: DATA_SHAPES,
		writers: ["view", "self", "host"],
		runs: ["nested"],
		script: async (writer, ctx, target) => {
			const log = [];
			const steps = {};
			steps.define = await ctx.outer.define(target.name, target.key, accessorDesc(log));
			steps.assign = await writer.assign(target.name, target.key, 50);
			steps.member = await writer.look(target.name, target.key);
			steps.x = await writer.look(target.name, "x");
			steps.log = log;
			return steps;
		}
	}
];

export function describePermissionRows(configs) {
	describe.each(configs)(
		"an accessor the run defined and a module's assignment, with the permission system on ($mode, $runtime)",
		(config) => {
			const opened = [];

			afterEach(async () => {
				for (const api of opened.splice(0)) await api.slothlet.shutdown();
			});

			/**
			 * The host defines an accessor on `data.obj` in a full run, and a module assigns to it through `self` and through
			 * the node it kept.
			 * @param {string} effect - What the rule on the module's writes says: `"allow"` or `"deny"`.
			 * @returns {Promise<object>} The answers, what the setter logged, and what the instance holds.
			 */
			async function assignedByModule(effect) {
				const { api, held } = await load(config, { mode: "on", rules: [{ caller: "ops.**", target: "data.**:write", effect }] });
				opened.push(api);
				const log = [];
				const { result } = await openRun(api, "plain", async (view) => {
					const host = directWriter((name) => targetOf(view, name));
					await host.define("obj", "l", accessorDesc(log));
					const out = {};
					for (const route of ["self", "kept"]) out[route] = await writerFor(route, api, view, held).assign("obj", "l", 50);
					out.x = await host.look("obj", "x");
					return out;
				});
				return { result, log, instance: await directWriter((name) => targetOf(api, name)).look("obj", "x") };
			}

			it("a rule that allows the write runs the setter", async () => {
				const { result, log, instance } = await assignedByModule("allow");
				expect(result.self).toEqual({ ok: true });
				expect(result.kept).toEqual({ ok: true });
				expect(log).toEqual([
					[7, 50],
					[50, 50]
				]);
				expect(result.x.read).toEqual({ ok: 50 });
				expect(instance.read).toEqual({ ok: 7 });
			});

			it("a rule that refuses the write does not run the setter", async () => {
				const { result, log, instance } = await assignedByModule("deny");
				expect(result.self.threw).toBeDefined();
				expect(result.kept.threw).toBeDefined();
				expect(log).toEqual([]);
				expect(result.x.read).toEqual({ ok: 7 });
				expect(instance.read).toEqual({ ok: 7 });
			});
		}
	);
}
