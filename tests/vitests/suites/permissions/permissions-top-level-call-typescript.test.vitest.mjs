/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-top-level-call-typescript.test.vitest.mjs
 *	@Date: 2026-12-28T00:21:00-08:00 (1798446060)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T00:21:00-08:00 (1798446060)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A call a TypeScript file's top level makes as the file loads, through an api the host handed it, is
 * decided as the file's module path, as a JavaScript file's is (docs/PERMISSIONS.md, "File-level code has its own
 * permission path"): the file runs from its compiled copy, and its calls are still the file's. Fast and strict
 * compilation, both runtimes, eager and lazy, on the first load and on a reload, before and after a top-level `await`.
 *
 * @description
 * Fixture (written at run time): the base holds `secret.mjs` (`get()` returns "S"). A module mounted at `mnt` holds
 * `q/w.ts`, whose module path is `mnt.q.w`; its top level calls `secret.get` through the host's api, kept on a global,
 * before and after an `await`, and logs each answer, or the error's code and the caller it names.
 * @module tests/vitests/suites/permissions/permissions-top-level-call-typescript
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "permissions-top-level-call-typescript");
const BASE = path.join(ROOT, "api");
const MOUNT = path.join(ROOT, "mnt");
const FILE = path.join(MOUNT, "q", "w.ts");
const LOG = "__slothletTopLevelTypeScriptLog";
const HOST = "__slothletTopLevelTypeScriptHost";

const CALL = [
	`try {`,
	`\tglobals.${LOG}.push(await globals.${HOST}.secret.get());`,
	`} catch (error) {`,
	`\tconst named = /caller '([^']*)'/.exec(String((error as any)?.message))?.[1] ?? null;`,
	`\tglobals.${LOG}.push(\`\${(error as any)?.code ?? String(error)}:\${named}\`);`,
	`}`
];

const SOURCE = [
	`const globals = globalThis as any;`,
	...CALL,
	`await null;`,
	...CALL,
	`export function f(): boolean {`,
	`\treturn true;`,
	`}`,
	``
].join("\n");

const rows = [];
for (const runtime of ["async", "live"]) {
	for (const mode of ["eager", "lazy"]) {
		for (const compile of ["fast", "strict"]) {
			rows.push({ runtime, mode, compile, name: "no rule", rules: [], expected: "S" });
			rows.push({
				runtime,
				mode,
				compile,
				name: "a deny rule on the module path",
				rules: [{ caller: "mnt.q.w", target: "secret.**", effect: "deny" }],
				expected: "PERMISSION_DENIED:mnt.q.w"
			});
		}
	}
}

describe.each(rows)(
	"a call a TypeScript file's top level makes as it loads > $runtime / $mode / $compile / $name",
	({ runtime, mode, compile, rules, expected }) => {
		let api;

		beforeEach(() => {
			rmSync(ROOT, { recursive: true, force: true });
			mkdirSync(BASE, { recursive: true });
			mkdirSync(path.dirname(FILE), { recursive: true });
			writeFileSync(path.join(BASE, "secret.mjs"), `export function get() {\n\treturn "S";\n}\n`);
			writeFileSync(FILE, SOURCE);
			globalThis[LOG] = [];
		});

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
			delete globalThis[HOST];
			delete globalThis[LOG];
			rmSync(ROOT, { recursive: true, force: true });
		});

		it("is decided as the file's module path, on the first load and on a reload", async () => {
			const typescript =
				compile === "fast" ? "fast" : { mode: "strict", types: { output: path.join(ROOT, "types.d.ts"), name: "TopLevelAPI" } };
			api = await slothlet({ base: BASE, runtime, mode, silent: true, typescript, permissions: { mode: "on", rules } });
			globalThis[HOST] = api;
			await api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
			expect(await api.mnt.q.w.f()).toBe(true);
			expect(globalThis[LOG]).toEqual([expected, expected]);
			await api.slothlet.api.reload("mnt-mod");
			expect(await api.mnt.q.w.f()).toBe(true);
			expect(globalThis[LOG]).toEqual([expected, expected, expected, expected]);
		});
	}
);

const FIX = "__slothletTopLevelTypeScriptFixture";

const kept = [
	{ name: "a leaf's own function, no rule", what: "g", denied: null, refused: false },
	{ name: "a leaf's own function, a deny on the leaf", what: "g", denied: "g", refused: true },
	{ name: "a leaf's own function, a deny on another leaf", what: "g", denied: "f", refused: false },
	{ name: "a closure of the top level, no rule", what: "own", denied: null, refused: false },
	{ name: "a closure of the top level, a deny on a leaf", what: "own", denied: "g", refused: false }
];

const keptRows = [];
for (const runtime of ["async", "live"]) {
	for (const mode of ["eager", "lazy"]) {
		for (const compile of ["fast", "strict"]) {
			for (const [index, row] of kept.entries()) keptRows.push({ runtime, mode, compile, index, ...row });
		}
	}
}

/**
 * The source of a file with no top-level `await` that keeps one of its functions on its first load, and calls it on the next.
 * @param {string} what - Which function it keeps.
 * @returns {string} The source.
 */
const keptSource = (what) =>
	[
		`const T = (globalThis as any).${FIX};`,
		`const own = (): unknown => T.api.secret.get();`,
		`export function g(): unknown {`,
		`\treturn T.api.secret.get();`,
		`}`,
		`if (T.kept) T.log.push(T.answer(T.kept));`,
		`else T.kept = { own, g }.${what};`,
		`export function f(): boolean {`,
		`\treturn true;`,
		`}`,
		``
	].join("\n");

describe.each(keptRows)(
	"a TypeScript function kept through full reloads > $runtime / $mode / $compile / $name",
	({ runtime, mode, compile, index, what, denied, refused }) => {
		let api;
		// Each row's file has a name of its own, as each source differs.
		const name = `kept${index}`;

		beforeEach(() => {
			rmSync(ROOT, { recursive: true, force: true });
			mkdirSync(BASE, { recursive: true });
			mkdirSync(path.dirname(FILE), { recursive: true });
			writeFileSync(path.join(BASE, "secret.mjs"), `export function get() {\n\treturn "S";\n}\n`);
			writeFileSync(path.join(MOUNT, "q", `${name}.ts`), keptSource(what));
			globalThis[FIX] = {
				log: [],
				answer: async (access) => {
					try {
						return await access();
					} catch (error) {
						return `${error.code}:${/caller '([^']*)'/.exec(String(error.message))?.[1] ?? null}`;
					}
				}
			};
		});

		afterEach(async () => {
			await api?.slothlet.shutdown();
			api = null;
			delete globalThis[FIX];
			rmSync(ROOT, { recursive: true, force: true });
		});

		it("is called by the next copy's top level after two full reloads", async () => {
			const typescript =
				compile === "fast" ? "fast" : { mode: "strict", types: { output: path.join(ROOT, "types.d.ts"), name: "TopLevelAPI" } };
			const rules = denied === null ? [] : [{ caller: `mnt.q.${name}.${denied}`, target: "secret.**", effect: "deny" }];
			const fix = globalThis[FIX];
			api = await slothlet({ base: BASE, runtime, mode, silent: true, typescript, permissions: { mode: "on", rules } });
			fix.api = api;
			await api.secret.get();
			await api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
			expect(await api.mnt.q[name].f()).toBe(true);
			for (let i = 0; i < 2; i++) {
				await api.slothlet.reload();
				expect(await api.mnt.q[name].f()).toBe(true);
			}
			const expected = refused ? `PERMISSION_DENIED:mnt.q.${name}.g` : "S";
			expect(await Promise.all(fix.log)).toEqual([expected, expected]);
		});
	}
);
