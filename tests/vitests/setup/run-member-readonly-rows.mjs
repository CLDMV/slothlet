/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/setup/run-member-readonly-rows.mjs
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
 * @fileoverview A member defined read-only in a run keeps refusing an assignment, as it does on a plain value (#1403).
 * @description
 * A run defines a member with `writable: false` on an object, a class instance, a function or an array, and assigns to
 * it. As on a plain value, the assignment throws a `TypeError` in strict code, `Reflect.set` answers false, the value and
 * the attributes stay, and defining it writable again makes it assignable. A member defined non-enumerable stays
 * non-enumerable once it is assigned to. Each row makes the steps on a plain twin and through one writer (the run's view,
 * a module's `self`, a node a module kept, the host through `api`, a node the host kept) in one kind of run, eager and
 * lazy, async and live. After a full run the instance holds what it held; a partial run and a call outside any run are
 * the controls. With the permission system on, a module's assignment is checked as a write: a rule that allows it gets
 * the plain answer, one that refuses it changes nothing.
 *
 * Fixture: `api_tests/api_test_run_member_definitions`, and `api_test_run_write_copies_extra` as the module the run mounts.
 * @module tests/vitests/setup/run-member-readonly-rows
 */

import { describe, expect, it, afterEach } from "vitest";
import { ALL_RUNS, ALL_WRITERS, DATA_SHAPES, directWriter, load, openRun, targetOf, writerFor } from "./run-member-definitions.mjs";

/**
 * The read-only descriptor a target takes: an array's `length` is fixed, so it keeps its own attributes.
 * @param {{name: string, key: string}} target - The target.
 * @returns {object} The descriptor.
 */
const readonlyFor = (target) =>
	target.key === "length"
		? { value: 3, writable: false, enumerable: false, configurable: false }
		: { value: 1, writable: false, enumerable: true, configurable: true };

const READONLY_TARGETS = [
	...DATA_SHAPES.map((shape) => ({ name: shape.name, key: "r" })),
	{ name: "list", key: "5" },
	{ name: "list", key: "0" },
	{ name: "list", key: "length" }
];

export const TITLE = "a member the run defined read-only";

export const SCENARIOS = [
	{
		name: "refuses an assignment",
		targets: READONLY_TARGETS,
		writers: ALL_WRITERS,
		runs: ALL_RUNS,
		script: async (writer, ctx, target) => {
			const steps = {};
			steps.define = await writer.define(target.name, target.key, readonlyFor(target));
			await ctx.mount();
			steps.strict = await writer.assign(target.name, target.key, 2);
			steps.reflect = await writer.reflectSet(target.name, target.key, 2);
			steps.after = await writer.look(target.name, target.key);
			if (target.key !== "length") {
				steps.redefine = await writer.define(target.name, target.key, { value: 1, writable: true, enumerable: true, configurable: true });
				steps.again = await writer.assign(target.name, target.key, 3);
				steps.final = await writer.look(target.name, target.key);
			}
			return steps;
		}
	},
	{
		name: "that was an existing member refuses an assignment",
		targets: [...DATA_SHAPES.map((shape) => ({ name: shape.name, key: "x" }))],
		writers: ["view", "self", "host"],
		runs: ["plain", "treeBefore", "nested", "outside"],
		script: async (writer, ctx, target) => {
			const steps = {};
			steps.define = await writer.define(target.name, target.key, { value: 7, writable: false, enumerable: true, configurable: true });
			steps.strict = await writer.assign(target.name, target.key, 8);
			steps.reflect = await writer.reflectSet(target.name, target.key, 8);
			steps.after = await writer.look(target.name, target.key);
			return steps;
		}
	},
	{
		name: "that is non-enumerable stays non-enumerable once assigned to",
		targets: DATA_SHAPES.map((shape) => ({ name: shape.name, key: "q" })),
		writers: ["view", "self"],
		runs: ["plain", "treeAfter", "nested", "outside", "partial"],
		script: async (writer, ctx, target) => {
			const steps = {};
			steps.define = await writer.define(target.name, target.key, { value: 1, writable: true, enumerable: false, configurable: true });
			await ctx.mount();
			steps.assign = await writer.assign(target.name, target.key, 2);
			steps.after = await writer.look(target.name, target.key);
			return steps;
		}
	}
];

export function describePermissionRows(configs) {
	describe.each(configs)("a read-only member and a module's assignment, with the permission system on ($mode, $runtime)", (config) => {
		const opened = [];

		afterEach(async () => {
			for (const api of opened.splice(0)) await api.slothlet.shutdown();
		});

		/**
		 * The host defines `r` read-only on `data.obj` in a full run, and a module assigns to it, through `self` and through
		 * the node it kept. Returns what each answered, and what the member reads afterwards.
		 * @param {string} effect - What the rule on the module's writes says: `"allow"` or `"deny"`.
		 * @returns {Promise<object>} The answers and the member.
		 */
		async function assignedByModule(effect) {
			const { api, held } = await load(config, { mode: "on", rules: [{ caller: "ops.**", target: "data.**:write", effect }] });
			opened.push(api);
			const { result } = await openRun(api, "plain", async (view) => {
				await directWriter((name) => targetOf(view, name)).define("obj", "r", {
					value: 1,
					writable: false,
					enumerable: true,
					configurable: true
				});
				const out = {};
				for (const route of ["self", "kept"]) out[route] = await writerFor(route, api, view, held).assign("obj", "r", 2);
				out.read = await directWriter((name) => targetOf(view, name)).look("obj", "r");
				return out;
			});
			return { result, instance: await directWriter((name) => targetOf(api, name)).look("obj", "r") };
		}

		it("a rule that allows the write gets the answer a plain value gives", async () => {
			const { result, instance } = await assignedByModule("allow");
			expect(result.self).toEqual({ threw: "TypeError" });
			expect(result.kept).toEqual({ threw: "TypeError" });
			expect(result.read.read).toEqual({ ok: 1 });
			expect(result.read.desc.ok).toContain('"writable":false');
			expect(instance.desc).toEqual({ ok: null });
		});

		it("a rule that refuses the write changes nothing", async () => {
			const { result, instance } = await assignedByModule("deny");
			expect(result.self.threw).toBeDefined();
			expect(result.kept.threw).toBeDefined();
			expect(result.read.read).toEqual({ ok: 1 });
			expect(result.read.desc.ok).toContain('"writable":false');
			expect(instance.desc).toEqual({ ok: null });
		});
	});
}
