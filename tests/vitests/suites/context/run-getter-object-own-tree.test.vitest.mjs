/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-getter-object-own-tree.test.vitest.mjs
 *	@Date: 2026-12-23T19:57:26-08:00 (1798084646)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-23T19:57:26-08:00 (1798084646)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview In a run with its own tree, an object a getter returns and a node exports is one object: what is written
 * through one is read through the other, in the run that wrote it and not outside it, whether the run owns the tree's
 * keys or borrows them from the instance.
 *
 * Expected answers are plain JavaScript's: `data.lent.node` returns `data.obj2`, so the two are one object.
 *
 * Fixture: `api_tests/api_test_936_borrow`.
 * @module tests/vitests/suites/context/run-getter-object-own-tree
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { borrowKeys, setTreeBorrow } from "#helpers/tree-borrow";

const FIXTURE = path.resolve(import.meta.dirname, "../../../../api_tests/api_test_936_borrow");
const BASE = path.join(FIXTURE, "api");
const EXTRA = path.join(FIXTURE, "extra");

const CONFIGS = [];
for (const mode of ["eager", "lazy"]) {
	for (const runtime of ["async", "live"]) CONFIGS.push({ mode, runtime });
}

describe.each(CONFIGS)("an object behind a getter in a run with its own tree ($mode, $runtime)", ({ mode, runtime }) => {
	describe.each(["owns", "borrows"])("the run %s the keys", (how) => {
		let api;
		let before;

		afterEach(async () => {
			if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
			api = null;
			setTreeBorrow(before);
		});

		const boot = async () => {
			before = setTreeBorrow(how === "borrows");
			api = await slothlet({ base: BASE, mode, runtime, silent: true });
			// The instance's object is read after the run, so in a lazy instance its folder is loaded first.
			await api.calls.capture();
		};
		const full = (body) => api.slothlet.context.run.self({}, body);
		const mount = async (view, name) => {
			await api.slothlet.api.add(name, EXTRA);
			if (how === "borrows") borrowKeys(view, ["data"]);
		};

		it("a write through the getter is read at the node's path", async () => {
			await boot();
			const got = await full(async (v) => {
				await mount(v, "extra");
				v.data.lent.node.z = 19;
				return [v.data.lent.node.z, v.data.obj2.z];
			});
			expect([got, api.data.obj2.z ?? null]).toEqual([[19, 19], null]);
		});

		it("a write at the node's path is read through the getter", async () => {
			await boot();
			const got = await full(async (v) => {
				await mount(v, "extra");
				v.data.obj2.z = 19;
				return [v.data.obj2.z, v.data.lent.node.z];
			});
			expect([got, api.data.obj2.z ?? null]).toEqual([[19, 19], null]);
		});

		it("a member deleted through the getter is gone at the node's path", async () => {
			await boot();
			const got = await full(async (v) => {
				await mount(v, "extra");
				delete v.data.lent.node.a;
				return ["a" in v.data.lent.node, "a" in v.data.obj2];
			});
			expect([got, api.data.obj2.a]).toEqual([[false, false], 1]);
		});

		it("three runs deep, a write through the getter is read at the node's path and stays in that run", async () => {
			await boot();
			const got = await full(async (v) => {
				await mount(v, "extra");
				const deep = await full(async (second) => {
					await mount(second, "extra2");
					return full(async (third) => {
						await mount(third, "extra3");
						third.data.lent.node.z = 19;
						return [third.data.lent.node.z, third.data.obj2.z, second.data.obj2.z ?? null];
					});
				});
				return [deep, v.data.obj2.z ?? null, v.data.lent.node.z ?? null];
			});
			expect([got, api.data.obj2.z ?? null]).toEqual([[[19, 19, null], null, null], null]);
		});
	});
});
