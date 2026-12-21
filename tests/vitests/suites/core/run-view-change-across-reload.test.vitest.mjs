/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/core/run-view-change-across-reload.test.vitest.mjs
 *	@Date: 2026-12-20T00:00:00-08:00 (1797753600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T00:00:00-08:00 (1797753600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A change made through a run's view stays in the run when the instance reloads while the run is open
 * (#1449).
 *
 * @description
 * A run made with `run.self()` or `scope({ self: true })` gets a view of the instance's tree. A member set, defined or
 * deleted through that view after a full reload (one that makes a new instance ID, or keeps it) is the run's change:
 * the instance reads as a plain twin that never ran the run.
 *
 * Every row runs in eager and lazy mode, on the async and live runtimes, with permissions off, on with the allow
 * policy, and on with the deny policy and the owner grant.
 *
 * @module tests/vitests/suites/core/run-view-change-across-reload
 */

import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

vi.setConfig({ hookTimeout: 60000, testTimeout: 60000 });

let root = null;
let base = null;

beforeAll(() => {
	root = makeTestTmpDirSync("run-view-change-across-reload");
	base = path.join(root, "api");
	mkdirSync(path.join(base, "tree", "first", "cns"), { recursive: true });
	writeFileSync(
		path.join(base, "tree", "first", "cns", "cns.mjs"),
		'export default function () {\n\treturn "cns";\n}\nexport function y() {\n\treturn "cy";\n}\n'
	);
	writeFileSync(path.join(base, "tree", "first", "deep.mjs"), 'export function deep() {\n\treturn "deep";\n}\n');
});

afterAll(() => {
	if (root) rmSync(root, { recursive: true, force: true });
});

/** The configurations every row runs under. */
const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const permissions of ["off", "allow", "deny"])
			CONFIGS.push({
				name: `${mode}/${runtime}/permissions ${permissions === "off" ? "off" : `on (${permissions})`}`,
				config: {
					mode,
					runtime,
					...(permissions === "allow" ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {}),
					...(permissions === "deny"
						? {
								permissions: { mode: "on", policy: "deny", owner: true, rules: [{ caller: "tree.**", target: "tree.**", effect: "allow" }] }
							}
						: {})
				}
			});

/**
 * The reloads the rows make while the run is open.
 * @type {Array<[string, (api: object) => Promise<unknown>]>}
 */
const RELOADS = [
	["a full reload", (api) => api.slothlet.reload()],
	["a full reload that keeps the instance ID", (api) => api.slothlet.reload({ instance: "keep" })]
];

/**
 * The changes a run makes through its view on `tree.first.cns`.
 * @type {Array<[string, (node: Function) => void]>}
 */
const CHANGES = [
	[
		"sets v",
		(node) => {
			node.v = 1;
		}
	],
	["defines v", (node) => Object.defineProperty(node, "v", { value: 1, writable: true, enumerable: true, configurable: true })],
	[
		"deletes y",
		(node) => {
			delete node.y;
		}
	]
];

/**
 * The runs that hand a view.
 * @type {Array<[string, (api: object, fn: (view: object) => Promise<void>) => Promise<void>]>}
 */
const RUNS = [
	["run.self()", (api, fn) => api.slothlet.context.run.self({}, fn)],
	["scope({ self: true })", (api, fn) => api.slothlet.context.scope({ context: {}, self: true, fn })]
];

/**
 * Await every node on the path to `tree.first.cns`.
 * @param {object} api - The api.
 * @returns {Promise<void>}
 */
async function settle(api) {
	await api.tree;
	await api.tree.first;
	await api.tree.first.cns;
}

/**
 * What `tree.first.cns` reads as: what calling it answers, and its listed members with what each holds.
 * @param {object} api - The api.
 * @returns {Promise<object>} The reading.
 */
async function read(api) {
	await settle(api);
	const node = api.tree.first.cns;
	const members = {};
	for (const key of Reflect.ownKeys(node)) {
		if (typeof key !== "string" || key === "length" || key === "name" || key === "prototype") continue;
		const value = node[key];
		members[key] = typeof value === "function" ? `fn:${value()}` : value;
	}
	return { call: node(), members };
}

for (const { name, config } of CONFIGS) {
	/**
	 * An instance on the fixture with `tree.first.cns` loaded.
	 * @returns {Promise<object>} The api.
	 */
	async function make() {
		const api = await slothlet({ ...config, base, silent: true });
		await settle(api);
		return api;
	}

	describe(`a change through a run's view stays in the run across a reload (#1449) - ${name}`, () => {
		for (const [runLabel, open] of RUNS)
			for (const [reloadLabel, reload] of RELOADS)
				for (const [changeLabel, change] of CHANGES) {
					it(`leaves the instance as the twin after a view of ${runLabel} ${changeLabel} past ${reloadLabel}`, async () => {
						const twin = await make();
						let expected;
						try {
							expected = await read(twin);
						} finally {
							await twin.slothlet.shutdown();
						}
						const api = await make();
						try {
							let openGate;
							const gate = new Promise((resolve) => (openGate = resolve));
							const ran = open(api, async (view) => {
								await gate;
								change(view.tree.first.cns);
							});
							await reload(api);
							openGate();
							await ran;
							expect(await read(api)).toEqual(expected);
						} finally {
							await api.slothlet.shutdown();
						}
					});
				}
	});
}
