/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-shared-object-two-paths.test.vitest.mjs
 *	@Date: 2026-12-23T12:45:26-08:00 (1798058726)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T12:45:26-08:00 (1798058726)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview One object a module exports at two paths, and hands out through a getter, is one object in a run with a
 * tree of its own (#1884, #2319).
 *
 * @description
 * A module exports one object as `data.dag.a`, `data.dag.b` and `data.obj2`, and a getter (`data.lent.node`) answers it
 * too. A run that mounts a module gets a tree of its own; every path and the getter still read and write the same
 * object there. The expected answers come from a plain-JavaScript twin: the same world built again for each run, the
 * same steps applied to it, a nested run starting from the world its outer run held. A partial run makes no copy and
 * writes the instance's object, as plain JS does.
 *
 * Fixture: written at `tmp/run-shared-object-two-paths` by the suite.
 * @module tests/vitests/suites/context/run-shared-object-two-paths
 */

import path from "node:path";
import { AsyncResource } from "node:async_hooks";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-shared-object-two-paths");
const BASE = path.join(ROOT, "api");
const EXT = path.join(ROOT, "ext");
const EXT2 = path.join(ROOT, "ext2");

const put = (file, lines) => {
	mkdirSync(path.dirname(file), { recursive: true });
	writeFileSync(file, `${lines.join("\n")}\n`);
};

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	put(path.join(BASE, "data", "data.mjs"), [
		"const shared = { k: 1, l: { m: 1 } };",
		"export const dag = { a: shared, b: shared };",
		"export const lent = {",
		"\tget node() {",
		"\t\treturn shared;",
		"\t}",
		"};",
		"export const obj2 = shared;",
		"export function ping() {",
		"\treturn 1;",
		"}"
	]);
	put(path.join(EXT, "ext.mjs"), ["export const mounted = true;"]);
	put(path.join(EXT2, "ext2.mjs"), ["export const mounted = true;"]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const PERMISSIONS = {
	"permissions off": undefined,
	"permissions precise": { mode: "on", policy: "allow", rules: [] },
	"permissions fast": { mode: "on", policy: "allow", rules: [], caller: { attribution: "fast" } }
};

/** The twin: the module's world as plain JavaScript holds it. */
const make = () => {
	const shared = { k: 1, l: { m: 1 } };
	return {
		dag: { a: shared, b: shared },
		lent: {
			get node() {
				return shared;
			}
		},
		obj2: shared
	};
};

/** What every path and the getter answer for the object. */
const read = (d) => [d.dag.a.k, d.dag.b.k, d.lent.node.k, d.obj2.k, d.dag.a.z, d.dag.b.z, d.lent.node.z, d.obj2.z, d.dag.a.l.m, d.obj2.l.m];

// outer: what the outer run does, in order ("add" mounts a module, giving the run a tree of its own); inner: what the
// nested run does; post: what the outer run reads after the nested run ends.
const SCENARIOS = [
	{
		name: "a write through the getter reads at the other path",
		outer: ["add"],
		inner: (d) => {
			d.lent.node.z = 19;
			return [d.lent.node.z, d.obj2.z, d.dag.a.z, d.dag.b.z];
		},
		post: (d) => [d.obj2.z, d.lent.node.z]
	},
	{
		name: "a write at the other path reads through the getter",
		outer: ["add"],
		inner: (d) => {
			d.obj2.z = 19;
			return [d.lent.node.z, d.obj2.z, d.dag.b.z];
		},
		post: (d) => [d.obj2.z, d.lent.node.z]
	},
	{
		name: "a write through the getter in a run nested in a nested run that has a tree of its own",
		outer: ["add"],
		inner: (d) => {
			d.lent.node.z = 19;
			return [d.obj2.z, d.dag.a.z];
		},
		innerTree: true,
		post: (d) => [d.obj2.z]
	},
	{
		name: "a write before the run mounts a module reads at every path after it",
		outer: [
			(d) => {
				d.dag.a.k = 5;
			},
			"add"
		],
		inner: (d) => [...read(d)],
		post: (d) => read(d)
	},
	{
		name: "a write after the run mounts a module reads at every path",
		outer: [
			"add",
			(d) => {
				d.dag.a.k = 5;
			}
		],
		inner: (d) => [...read(d)],
		post: (d) => read(d)
	},
	{
		name: "a write before and a write after the mount",
		outer: [
			(d) => {
				d.dag.a.k = 5;
			},
			"add",
			(d) => {
				d.obj2.z = 6;
			}
		],
		inner: (d) => {
			d.lent.node.k = 7;
			return read(d);
		},
		post: (d) => read(d)
	},
	{
		name: "a delete and a define through one path read at the others",
		outer: ["add"],
		inner: (d) => {
			delete d.dag.a.k;
			Object.defineProperty(d.lent.node, "z", { value: 8, enumerable: true, configurable: true, writable: true });
			return [...("k" in d.dag.b ? [1] : [0]), ...read(d)];
		},
		post: (d) => [...("k" in d.dag.b ? [1] : [0]), ...read(d)]
	},
	{
		name: "a nested run opened before the outer run's write reads what it started with",
		outer: ["add"],
		inner: async (d, h) => {
			const before = read(d);
			await h.late((o) => {
				o.dag.a.k = 5;
			});
			return [before, read(d)];
		},
		post: (d) => read(d)
	}
];

const configs = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"]) for (const permissions of Object.keys(PERMISSIONS)) configs.push([mode, runtime, permissions]);

describe.each(configs)("one object at two paths, %s %s %s", (mode, runtime, permissions) => {
	let api;
	beforeEach(async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: PERMISSIONS[permissions] });
		await api.data.ping();
	});
	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
	});

	describe.each([true, false])("outer run with a tree of its own: %s", (tree) => {
		it.each(SCENARIOS.map((scenario) => [scenario.name, scenario]))("%s", async (name, scenario) => {
			// The twin: each run's world is the module's world built again, with the outer run's earlier steps applied.
			const outerWorld = make();
			const innerWorld = make();
			for (const step of scenario.outer) if (step !== "add") step(outerWorld);
			for (const step of scenario.outer) if (step !== "add") step(innerWorld);
			const want = {
				inner: await scenario.inner(innerWorld, { late: async (fn) => fn(outerWorld) }),
				post: scenario.post(outerWorld),
				instance: read(make())
			};
			const got = {};
			await api.slothlet.context.run.self({}, async (outer) => {
				const late = new AsyncResource("late");
				for (const step of scenario.outer) {
					if (step === "add") {
						if (tree) await outer.slothlet.api.add("ext", EXT);
					} else step(outer.data);
				}
				await api.slothlet.context.run.self({}, async (inner) => {
					if (scenario.innerTree) await inner.slothlet.api.add("ext2", EXT2);
					got.inner = await scenario.inner(inner.data, { late: async (fn) => late.runInAsyncScope(() => fn(outer.data)) });
				});
				got.post = scenario.post(outer.data);
			});
			got.instance = read(api.data);
			expect(got).toEqual(want);
		});
	});

	it("a partial run with a tree of its own writes the instance's object, as plain JS does", async () => {
		const world = make();
		world.dag.a.k = 4;
		const want = [world.dag.b.k, world.lent.node.k, world.obj2.k, ...read(world)];
		const got = [];
		await api.slothlet.context.scope({
			context: {},
			isolation: "partial",
			self: true,
			fn: async (view) => {
				await view.slothlet.api.add("ext", EXT);
				view.data.dag.a.k = 4;
				got.push(view.data.dag.b.k, view.data.lent.node.k, view.data.obj2.k);
			}
		});
		got.push(...read(api.data));
		expect(got).toEqual(want);
	});
});
