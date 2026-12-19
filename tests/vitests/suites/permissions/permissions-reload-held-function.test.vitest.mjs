/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-reload-held-function.test.vitest.mjs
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
 * @fileoverview A function a file exported before a reload keeps running as its own leaf while the reload's copy of the
 * file is still evaluating its top level.
 *
 * @description
 * Fixture (written to tmp/): `win/d2/w.mjs` (mounted as module `w`) waits on a gate the test controls at its top level on its
 * second load, then compiles a string with `vm`. Its `f()` compiles a string with `vm` too. Rules open the capability to
 * `w.d2.**` and deny it to `w.d2.w.f`. A function held from before the reload stays refused while the new top level is
 * waiting, and a rule on the folder still opens the new top level.
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "permissions-reload-held-function");
const OPEN = { caller: "**", target: "**", effect: "allow" };
const REFUSED = "refused";
const KEY = "__reloadHeldFunction1496";

const MATRIX = [];
for (const runtime of ["live", "async"]) {
	for (const mode of ["eager", "lazy"]) MATRIX.push({ runtime, mode });
}

const GATED = `import vm from "node:vm";
const gate = globalThis.${KEY};
gate.loads++;
if (gate.loads > 1) {
	gate.reached();
	await gate.wait;
}
let top;
try {
	top = vm.runInThisContext("1+1");
} catch {
	top = "refused";
}
export function f() {
	try {
		return vm.runInThisContext("1+1");
	} catch {
		return "refused";
	}
}
export function g() {
	return top;
}
`;

const PLAIN = `import vm from "node:vm";
let outcome;
try {
	outcome = vm.runInThisContext("1+1");
} catch {
	outcome = "refused";
}
export function f() {
	return outcome;
}
`;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(path.join(ROOT, "win", "d2"), { recursive: true });
	mkdirSync(path.join(ROOT, "mod", "d2"), { recursive: true });
	mkdirSync(path.join(ROOT, "base"), { recursive: true });
	writeFileSync(path.join(ROOT, "base", "plain.mjs"), "export function p() {\n\treturn 1;\n}\n");
	writeFileSync(path.join(ROOT, "win", "d2", "w.mjs"), GATED);
	writeFileSync(path.join(ROOT, "mod", "d2", "evil.mjs"), PLAIN);
});

afterAll(() => {
	delete globalThis[KEY];
	rmSync(ROOT, { recursive: true, force: true });
});

function newGate() {
	const gate = { loads: 0 };
	gate.arrived = new Promise((resolve) => {
		gate.reached = resolve;
	});
	gate.wait = new Promise((resolve) => {
		gate.open = resolve;
	});
	globalThis[KEY] = gate;
	return gate;
}

function boot(entry, base, rules) {
	return slothlet({
		base: path.join(ROOT, base),
		runtime: entry.runtime,
		mode: entry.mode,
		silent: true,
		permissions: { policy: "deny", caller: { attribution: "precise" }, rules: [OPEN, ...rules] }
	});
}

describe("a function held from before a reload while the reload's top level waits", () => {
	it.each(MATRIX)(
		"stays refused where its own rule denies, and the folder's rule opens the new top level [$runtime/$mode]",
		async (entry) => {
			const gate = newGate();
			const api = await boot(entry, "base", [
				{ caller: "w.d2.**", target: "capability:code", effect: "allow" },
				{ caller: "w.d2.w.f", target: "capability:code", effect: "deny" }
			]);
			try {
				await api.slothlet.api.add("w", path.join(ROOT, "win"), { id: "w" });
				const held = api.w.d2.w.f;
				expect(await held()).toBe(REFUSED);
				const reload = api.slothlet.api.reload("w.d2");
				await gate.arrived;
				const during = held();
				gate.open();
				await reload;
				expect(await during).toBe(REFUSED);
				expect(await api.w.d2.w.g()).toBe(2);
				expect(await held()).toBe(REFUSED);
			} finally {
				gate.open();
				await api.shutdown();
			}
		}
	);
});

describe("a rule on a bare file does not open its top level", () => {
	it.each(MATRIX)("before or after the reload [$runtime/$mode]", async (entry) => {
		const api = await boot(entry, "base", [{ caller: "m.d2.evil", target: "capability:code", effect: "allow" }]);
		try {
			await api.slothlet.api.add("m", path.join(ROOT, "mod"), { id: "m" });
			const before = await api.m.d2.evil.f();
			await api.slothlet.api.reload("m.d2");
			const after = await api.m.d2.evil.f();
			expect({ before, after }).toEqual({ before: REFUSED, after: REFUSED });
		} finally {
			await api.shutdown();
		}
	});
});
