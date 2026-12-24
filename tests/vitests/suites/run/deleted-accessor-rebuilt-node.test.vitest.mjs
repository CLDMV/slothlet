/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/deleted-accessor-rebuilt-node.test.vitest.mjs
 *	@Date: 2026-12-23T22:28:30-08:00 (1798093710)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T22:28:30-08:00 (1798093710)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A setter a module deleted does not run on a node the build hoisted, put back after a removal, or built
 * from a folder that repeats its name (#1823).
 *
 * @description
 * Fixture `api_test_1823_rebuilt_node`: the module deletes the accessor `level` of its object, and a write of `level`
 * is then a data write, as on the object itself.
 *
 * @module tests/vitests/suites/run/deleted-accessor-rebuilt-node
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_1823_rebuilt_node");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

const merge = { api: { collision: { mode: { initial: "merge", api: "merge" } } } };

const SHAPES = {
	"a mount beside another file": {
		keys: ["gauge"],
		base: "base-hoist",
		build: async (api) => {
			await api.slothlet.api.add("gauge", path.join(FIXTURE, "hoist"), { id: "one" });
		}
	},
	"an object inside an export, after a module added there was removed": {
		keys: ["panel", "left", "gauge"],
		base: "nested",
		config: merge,
		build: async (api) => {
			await api.panel.ping();
			await api.slothlet.api.add("panel.left.gauge", path.join(FIXTURE, "two"), { id: "two" });
			await api.slothlet.api.remove("two");
		}
	},
	"a folder of the same name beside another file": {
		keys: ["gauge"],
		base: "folder",
		build: async () => {}
	}
};

const WRITERS = {
	"the host": (api, keys) => {
		keys.reduce((node, key) => node[key], api).level = 5;
	},
	"a module": (api, keys) => api.ctl.write(keys),
	"the host in a run": (api, keys) =>
		api.slothlet.context.run.self({}, (view) => {
			keys.reduce((node, key) => node[key], view).level = 5;
			return keys.reduce((node, key) => node[key], view).level;
		}),
	"a module in a run": (api, keys) =>
		api.slothlet.context.run.self({}, async (view) => {
			await view.ctl.write(keys);
			return keys.reduce((node, key) => node[key], view).level;
		})
};

describe.each(CONFIGS)("a deleted accessor on a rebuilt node — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	describe.each(Object.entries(SHAPES))("%s", (_name, shape) => {
		it.each(Object.keys(WRITERS))("a write by %s is a data write", async (writer) => {
			api = await slothlet({ base: path.join(FIXTURE, shape.base), mode, runtime, silent: true, ...shape.config });
			await shape.build(api);
			const node = () => shape.keys.reduce((at, key) => at[key], api);
			await node().seen();
			await node().drop();
			const inRun = writer.endsWith("in a run");
			const value = await WRITERS[writer](api, shape.keys);
			// A write in a run stays in the run: the instance keeps the member its module deleted.
			expect([await node().seen(), inRun ? value : node().level]).toEqual([[], 5]);
		});
	});
});
