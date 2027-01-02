/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-reload-top-level-placement.test.vitest.mjs
 *	@Date: 2026-12-18T00:00:00-08:00 (1797580800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T00:00:00-08:00 (1797580800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file's top-level code runs as the file's module path after a reload of the folder holding it, as it
 * did on the first load, whichever leaf's call loads the file.
 *
 * @description
 * Fixture (written to tmp/): `mod/d2/evil.mjs` (mounted as module `m`) compiles a string with `vm` at its top level and exposes the outcome
 * through `f()`. Under a deny policy a rule on the folder or the module opens the capability for the top level, and a
 * rule on a sibling file or another module does not. The same rows run before the reload as controls.
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "permissions-reload-top-level-placement");
const OPEN = { caller: "**", target: "**", effect: "allow" };
const REFUSED = "refused";

const MATRIX = [];
for (const runtime of ["live", "async"]) {
	for (const mode of ["eager", "lazy"]) MATRIX.push({ runtime, mode });
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(ROOT, "mod", "d2"), { recursive: true });
	mkdirSync(path.join(ROOT, "base"), { recursive: true });
	writeFileSync(path.join(ROOT, "base", "plain.mjs"), "export function p() {\n\treturn 1;\n}\n");
	mkdirSync(path.join(ROOT, "race", "d1", "d2"), { recursive: true });
	writeFileSync(path.join(ROOT, "race", "d1", "d2", "late.mjs"), 'export function f() {\n\treturn "late";\n}\n');
	writeFileSync(path.join(ROOT, "mod", "top.mjs"), "export function t() {\n\treturn 1;\n}\n");
	writeFileSync(
		path.join(ROOT, "mod", "d2", "evil.mjs"),
		'import vm from "node:vm";\nlet outcome;\ntry {\n\toutcome = vm.runInThisContext("1+1");\n} catch {\n\toutcome = "refused";\n}\nexport function f() {\n\treturn outcome;\n}\n'
	);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

const ROWS = [
	["a rule on the module's folder opens the top level", "m.d2.**", 2],
	["a rule on the whole module opens the top level", "m.**", 2],
	["a rule on the leaf the file exports does not", "m.d2.evil.f", REFUSED],
	["a rule on a sibling file of the module does not", "m.top.**", REFUSED],
	["a rule on another module does not", "other.**", REFUSED]
];

describe("a file's top-level code after a reload of its folder is placed as the file's module path", () => {
	for (const [label, caller, expected] of ROWS) {
		it.each(MATRIX)(`${label}, before and after the reload [$runtime/$mode]`, async (entry) => {
			const api = await slothlet({
				base: path.join(ROOT, "base"),
				runtime: entry.runtime,
				mode: entry.mode,
				silent: true,
				permissions: {
					policy: "deny",
					caller: { attribution: "precise" },
					rules: [OPEN, { caller, target: "capability:code", effect: "allow" }]
				}
			});
			try {
				await api.slothlet.api.add("m", path.join(ROOT, "mod"), { id: "m" });
				const before = await api.m.d2.evil.f();
				await api.slothlet.api.reload("m.d2");
				const after = await api.m.d2.evil.f();
				expect({ before, after }).toEqual({ before: expected, after: expected });
			} finally {
				await api.shutdown();
			}
		});
	}
});

describe("reloads of one folder that overlap in time (#1527)", () => {
	it.each(["live", "async"])(
		"a call made while the folder reloads twice answers, and so does the next one [%s/lazy/permissions on]",
		async (runtime) => {
			const api = await slothlet({
				base: path.join(ROOT, "race"),
				runtime,
				mode: "lazy",
				silent: true,
				permissions: { mode: "on", policy: "allow", rules: [] }
			});
			try {
				await api.d1.d2.late.f();
				for (let round = 0; round < 20; round++) {
					const settled = await Promise.allSettled([
						api.slothlet.api.reload("d1.d2"),
						api.d1.d2.late.f(),
						api.slothlet.api.reload("d1.d2"),
						api.d1.d2.late.f()
					]);
					expect(settled.map((entry) => entry.status)).toEqual(["fulfilled", "fulfilled", "fulfilled", "fulfilled"]);
					expect(await api.d1.d2.late.f()).toBe("late");
				}
			} finally {
				await api.shutdown();
			}
		}
	);
});
