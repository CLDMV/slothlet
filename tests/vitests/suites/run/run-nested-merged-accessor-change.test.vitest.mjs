/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-nested-merged-accessor-change.test.vitest.mjs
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
 * @fileoverview A write in a run opened inside another run goes by the accessor a `merge-replace` mount put on a node
 * over a file's own data member, when the module changes that accessor after the runs opened (#1823).
 *
 * @description
 * Fixture `api_test_1823_merged_change`.
 *
 * @module tests/vitests/suites/run/run-nested-merged-accessor-change
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_1823_merged_change");

const CONFIGS = [
	{ mode: "eager", runtime: "async" },
	{ mode: "lazy", runtime: "async" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
];

describe.each(CONFIGS)("a merged accessor changed after nested runs opened — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	describe.each(["deleted", "replaced", "data"])("the accessor %s by its module", (change) => {
		it.each([1, 2, 3])("a write %i runs deep runs the setter held at the start", async (depth) => {
			const collision = { mode: { initial: "merge-replace", api: "merge-replace" } };
			api = await slothlet({ base: path.join(FIXTURE, "api"), mode, runtime, silent: true, api: { collision } });
			await api.p.base;
			await api.slothlet.api.add("p", path.join(FIXTURE, "one"), { id: "one" });
			await api.p.seen();
			await api.ctl.ping();
			let open;
			let go;
			const opened = new Promise((resolve) => (open = resolve));
			const changed = new Promise((resolve) => (go = resolve));
			const body = async (view) => {
				open();
				await changed;
				view.p.me = 5;
				return view.p.me;
			};
			const nest = (left) => api.slothlet.context.run.self({}, left <= 1 ? body : () => nest(left - 1));
			const done = nest(depth);
			await opened;
			await api.p[change]();
			go();
			const value = await done;
			expect([await api.p.seen(), value]).toEqual([["old"], 15]);
		});
	});
});
