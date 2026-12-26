/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-borrow-cold-call.test.vitest.mjs
 *	@Date: 2026-12-20T08:28:32-08:00 (1797784112)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T08:39:27-08:00 (1797784767)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A call of a member below a top-level key a run borrows, made while the key's files have not loaded
 * (#1792): it runs once the file has loaded, as it does outside a run and inside every other kind of run, and a deny on
 * the function still refuses it.
 * @module tests/vitests/suites/run/run-borrow-cold-call
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { borrowKeys, setTreeBorrow } from "#helpers/tree-borrow";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_run_borrow_cold");
const EXTRA = path.join(FIXTURE, "extra");
const MODULES = ["deep", "user"];

/** The permission settings, with what a call of the function answers under each. */
const PERMISSIONS = [
	["permissions off", {}, 1],
	["permissions on", { mode: "on", policy: "allow", rules: [] }, 1],
	[
		"a deny on the function",
		{ mode: "on", policy: "allow", rules: [{ caller: "user.**", target: "deep.sub.file.get", effect: "deny" }] },
		"PERMISSION_DENIED"
	]
];

/**
 * Where the calls are made.
 * @type {Array<[string, function(object, function(): *): Promise<*>]>}
 */
const CONTEXTS = [
	["outside a run", async (_api, fn) => fn()],
	["inside a snapshot run", (api, fn) => api.slothlet.context.run({}, fn)],
	[
		"inside a run with a tree of its own",
		(api, fn) =>
			api.slothlet.context.run.self({}, async () => {
				await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
				return fn();
			})
	],
	[
		"inside a run that borrows the keys",
		async (api, fn) => {
			const before = setTreeBorrow(true);
			try {
				return await api.slothlet.context.run.self({}, async (view) => {
					await api.slothlet.api.add("extra", EXTRA, { id: "extra" });
					borrowKeys(view, MODULES);
					return fn();
				});
			} finally {
				setTreeBorrow(before);
			}
		}
	]
];

describe.each(getMatrixConfigs({}))("a call below a borrowed key before it has loaded > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	for (const [context, within] of CONTEXTS) {
		it.each(PERMISSIONS)(`${context}, every call answers as the loaded function's, under %s`, async (_label, permissions, answer) => {
			const run = async (operation) => {
				api = await slothlet({ ...config, base: path.join(FIXTURE, "base"), silent: true, permissions });
				for (const key of MODULES) await api.slothlet.api.add(key, path.join(FIXTURE, key), { id: key });
				const result = await within(api, () => api.user[operation]());
				await api.shutdown();
				api = null;
				return result;
			};
			expect(await run("callFirst")).toEqual({ called: answer, element: 1 });
			expect(await run("readThenCall")).toBe(answer);
			expect(await run("callTwice")).toEqual([answer, answer]);
		});
	}
});
