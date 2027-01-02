/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/smart-flattening/object-self-reference-identity.test.vitest.mjs
 *	@Date: 2026-11-28T17:36:26-08:00 (1795916186)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:47:30-08:00 (1798825650)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview An object that refers to itself keeps its identity on the api, as a function that holds itself does
 * (#1061).
 *
 * @description
 * Fixture `api_test_object_loop`:
 *
 * ```text
 * api/
 * ├── thing.mjs        → const thing = { a: 1 }; thing.loop = thing; export default thing;
 * ├── tree.mjs         → const tree = { a: 1, child: { n: 2 } }; tree.child.up = tree; export default tree;
 * └── box/
 *     ├── box.mjs      → const box = { b: 1 }; box.loop = box; export default box;
 *     └── other.mjs    → export const x = 1;
 * ```
 *
 * In plain JS `thing.loop === thing` and `tree.child.up === tree`, so `api.thing.loop` is `api.thing`, and
 * `api.tree.child.up` is `api.tree`, in every mode and runtime.
 *
 * @module tests/vitests/suites/smart-flattening/object-self-reference-identity
 */
import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const BASE = path.resolve(process.cwd(), "api_tests/api_test_object_loop/api");

describe.each(getMatrixConfigs())("an object that refers to itself (#1061) > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("api.thing.loop is api.thing", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		expect(await api.thing.a).toBe(1);
		expect(await api.thing.loop.a).toBe(1);
		expect(api.thing.loop).toBe(api.thing);
		expect(api.thing.loop.loop).toBe(api.thing);
	});

	it("api.tree.child.up is api.tree", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		expect(await api.tree.child.n).toBe(2);
		expect(api.tree.child.up).toBe(api.tree);
	});

	it("a folder's self-named default that refers to itself: api.box.loop is api.box", async () => {
		api = await slothlet({ ...config, base: BASE, silent: true });
		expect(await api.box.b).toBe(1);
		expect(await api.box.other.x).toBe(1);
		expect(api.box.loop).toBe(api.box);
	});
});
