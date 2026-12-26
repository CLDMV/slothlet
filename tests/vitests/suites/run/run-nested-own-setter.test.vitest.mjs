/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/run-nested-own-setter.test.vitest.mjs
 *	@Date: 2026-12-14T00:00:00-08:00 (1797235200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T00:00:00-08:00 (1797235200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A setter the module's own object defines, written in a `run.self` nested inside a full-isolation run, keeps its write in the nested run.
 * @description
 * In plain JS a setter writes what `this` holds. A run holds its own copy of the module's object, so a setter reached from
 * a run writes that copy and the instance is unchanged once the run ends. The same holds for a `run.self` opened inside a
 * run with full isolation.
 *
 * Fixture (written at run time): `data/data.mjs` exports `obj`, a plain object with a member `store` and a setter `sx`
 * that writes `this.store`.
 * @module tests/vitests/suites/run/run-nested-own-setter
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-nested-own-setter");

let loads = 0;

/**
 * Write the fixture into a folder of its own.
 * @returns {string} The folder.
 */
function writeFixture() {
	const base = path.join(ROOT, `api-${loads++}`);
	mkdirSync(path.join(base, "data"), { recursive: true });
	writeFileSync(
		path.join(base, "data", "data.mjs"),
		[
			"export const obj = {",
			"\tstore: 0,",
			"\tset sx(v) {",
			"\t\tthis.store = v;",
			"\t},",
			"\tget sx() {",
			"\t\treturn this.store;",
			"\t}",
			"};",
			"export function app() {",
			"\treturn obj.store;",
			"}"
		].join("\n") + "\n"
	);
	return base;
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const CONFIGS = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) => ["off", "allow"].map((permissions) => ({ mode, runtime, permissions })))
);

describe.each(CONFIGS)(
	"an own setter in a nested run.self ($mode, $runtime, permissions $permissions)",
	({ mode, runtime, permissions }) => {
		/**
		 * Load the fixture under this row's settings.
		 * @returns {Promise<object>} The api.
		 */
		const load = async () => {
			const api = await slothlet({
				base: writeFixture(),
				silent: true,
				mode,
				runtime,
				...(permissions === "allow" ? { permissions: { policy: "allow", rules: [] } } : {})
			});
			await api.data;
			return api;
		};

		it.each([
			["a full-isolation run", { isolation: "full" }],
			["a run", {}]
		])("a write in a run.self inside %s stays in that run.self", async (_label, options) => {
			const api = await load();
			try {
				const seen = await api.slothlet.context.run(options, async () =>
					api.slothlet.context.run.self({}, async (view) => {
						view.data.obj.sx = 5;
						return view.data.obj.sx;
					})
				);
				expect(seen).toBe(5);
				expect(api.data.app()).toBe(0);
				expect(api.data.obj.store).toBe(0);
			} finally {
				await api.shutdown();
			}
		});

		it("a write in a run.self inside a scope with full isolation stays in that run.self", async () => {
			const api = await load();
			try {
				const seen = await api.slothlet.context.scope({
					context: {},
					isolation: "full",
					fn: async () =>
						api.slothlet.context.run.self({}, async (view) => {
							view.data.obj.sx = 5;
							return view.data.obj.sx;
						})
				});
				expect(seen).toBe(5);
				expect(api.data.app()).toBe(0);
			} finally {
				await api.shutdown();
			}
		});
	}
);
