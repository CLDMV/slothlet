/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-view-removed-folder.test.vitest.mjs
 *	@Date: 2026-12-15T05:32:48-08:00 (1797341568)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-15T05:41:40-08:00 (1797342100)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A run open across `remove()` of the folder it reads (#1539).
 * @description
 * A run opened across `api.slothlet.api.remove("d1")` reads `view.d1` after the removal: awaiting it settles with the
 * run's object, as eager answers. Awaiting it must not wait on a load that never settles the node.
 * @module tests/vitests/suites/run/run-view-removed-folder
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const API = resolve("api_tests/api_test_run_removed_folder/api");

const matrix = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});

describe.each(matrix)("a run open across remove() of the folder it reads ($mode, $runtime)", ({ mode, runtime }) => {
	it("a read made before the removal and returned after it settles with the run's object", async () => {
		api = await slothlet({ base: API, mode, runtime, silent: true });
		await api.d1.d2.leaf.f();
		let release;
		const gate = new Promise((resolveGate) => (release = resolveGate));
		const done = api.slothlet.context.run.self({}, async (view) => {
			void view.d1;
			await gate;
			return view.d1;
		});
		expect(await api.slothlet.api.remove("d1")).toBe(true);
		release();
		const read = await done;
		expect(Reflect.ownKeys(read)).toEqual(["d2"]);
		expect(Reflect.ownKeys(read.d2)).toEqual(["leaf"]);
		expect(typeof read.d2.leaf.f).toBe("function");
	});

	it("a first read made after the removal settles with the run's object", async () => {
		api = await slothlet({ base: API, mode, runtime, silent: true });
		await api.d1.d2.leaf.f();
		let release;
		const gate = new Promise((resolveGate) => (release = resolveGate));
		const done = api.slothlet.context.run.self({}, async (view) => {
			await gate;
			return view.d1;
		});
		expect(await api.slothlet.api.remove("d1")).toBe(true);
		release();
		const read = await done;
		expect(Reflect.ownKeys(read)).toEqual(["d2"]);
		expect(Reflect.ownKeys(read.d2)).toEqual(["leaf"]);
		expect(typeof read.d2.leaf.f).toBe("function");
	});
});
