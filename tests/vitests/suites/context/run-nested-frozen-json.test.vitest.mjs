/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/run-nested-frozen-json.test.vitest.mjs
 *	@Date: 2026-12-28T00:09:43-08:00 (1798445383)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T00:09:43-08:00 (1798445383)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `JSON.stringify` of an object a run closed reads its accessors, in a run and in a run opened in one, as
 * on a plain object taken through the same steps.
 *
 * Fixture (written at run time): `api/data/obj.mjs` exports an object with a data member and an accessor.
 */
import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "run-nested-frozen-json");
const BASE = path.join(ROOT, "api");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(BASE, "data"), { recursive: true });
	writeFileSync(
		path.join(BASE, "data", "obj.mjs"),
		"let stored = 1;\nexport default { dat: 1, get acc() { return stored; }, set acc(value) { stored = value; } };\n"
	);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * The plain object the fixture's export is.
 * @returns {object} The object.
 */
function plain() {
	let stored = 1;
	return {
		dat: 1,
		get acc() {
			return stored;
		},
		set acc(value) {
			stored = value;
		}
	};
}

const STEPS = [
	["a new setter, then a freeze", (o) => (Object.defineProperty(o, "acc", { set: () => {} }), Object.freeze(o))],
	["a freeze", (o) => Object.freeze(o)],
	["a new setter, then a seal", (o) => (Object.defineProperty(o, "acc", { set: () => {} }), Object.seal(o))],
	["a seal", (o) => Object.seal(o)]
];

const CONFIGS = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"]) for (const guarded of [false, true]) CONFIGS.push({ mode, runtime, guarded });

describe.each(CONFIGS)("$mode/$runtime / permissions $guarded: JSON of an object a run closed", ({ mode, runtime, guarded }) => {
	const WAYS = [
		["a run", (api, body) => api.slothlet.context.run.self({}, body)],
		["a nested run", (api, body) => api.slothlet.context.run.self({}, () => api.slothlet.context.run.self({}, body))]
	];
	describe.each(WAYS)("in %s", (_way, open) => {
		it.each(STEPS)("reads every member after %s", async (_name, steps) => {
			const twin = plain();
			steps(twin);
			const api = await slothlet({
				base: BASE,
				mode,
				runtime,
				silent: true,
				...(guarded ? { permissions: { mode: "on", policy: "allow", rules: [] } } : {})
			});
			await api.data.obj;
			const read = await open(api, (view) => {
				steps(view.data.obj);
				return JSON.stringify(view.data.obj);
			});
			expect(read).toBe(JSON.stringify(twin));
			expect(Object.isExtensible(api.data.obj)).toBe(true);
			await api.slothlet.shutdown();
		});
	});
});
