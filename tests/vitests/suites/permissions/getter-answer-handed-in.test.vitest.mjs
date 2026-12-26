/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/getter-answer-handed-in.test.vitest.mjs
 *	@Date: 2026-12-20T02:34:43-08:00 (1797762883)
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
 * @fileoverview An object one module hands another, kept by the module that received it in a plain array, in a Proxy
 * array of its own and as a member of an object (#1469): its function, called through each holder, is the same function
 * to the rules, whether the holder is a data member or a getter's answer, outside a run and inside every kind of run.
 * @module tests/vitests/suites/permissions/getter-answer-handed-in
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { borrowKeys, setTreeBorrow } from "#helpers/tree-borrow";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const FIXTURE = path.resolve("api_tests/api_test_getter_handed_in");
const EXTRA = path.join(FIXTURE, "extra");
const MODULES = ["target", "ns", "giver", "user"];

/**
 * Load the base and the fixture's modules, and have `giver` hand `ns` its object.
 * @param {object} config - The matrix configuration.
 * @param {object} permissions - The permission settings.
 * @returns {Promise<object>} The composed api.
 */
async function load(config, permissions) {
	const api = await slothlet({ ...config, base: path.join(FIXTURE, "base"), silent: true, permissions });
	for (const key of MODULES) await api.slothlet.api.add(key, path.join(FIXTURE, key), { id: key });
	await api.giver.give();
	return api;
}

/** The permission settings the rows run under, with whether they deny `user` the target. */
const PERMISSIONS = [
	["permissions off", {}, false],
	["permissions on", { mode: "on", policy: "allow", rules: [] }, false],
	["a deny on the target", { mode: "on", policy: "allow", rules: [{ caller: "user.**", target: "target.**", effect: "deny" }] }, true]
];

/**
 * Where the calls run: outside any run, inside a snapshot run, inside a run with a tree of its own, and inside a run
 * that has one and borrows the fixture's modules from the tree it started on.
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

describe.each(getMatrixConfigs({}))("getter answer: an object another module handed in > Config: $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	for (const [context, within] of CONTEXTS) {
		it.each(PERMISSIONS)(
			`${context}, the handed object's function answers alike through every holder, under %s`,
			async (_label, permissions, denied) => {
				api = await load(config, permissions);
				const one = denied ? { error: "PERMISSION_DENIED" } : { value: "pong" };
				expect(await within(api, () => api.user.callAll())).toEqual({
					object: one,
					array: one,
					proxy: one,
					getterObject: one,
					getterArray: one,
					getterProxy: one
				});
			}
		);
	}
});
