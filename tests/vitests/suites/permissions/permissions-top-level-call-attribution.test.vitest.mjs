/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-top-level-call-attribution.test.vitest.mjs
 *	@Date: 2026-12-19T10:22:09-08:00 (1797704529)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T10:35:41-08:00 (1797705341)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A call a file's top level makes as the file loads, through an api the host handed it, is decided as the
 * file's module path (docs/PERMISSIONS.md, "File-level code has its own permission path"; #1716): allowed with no rule
 * or an allow rule on that path, refused under a deny rule on it, and not reached by a rule on the file's leaves alone.
 * The same holds on both runtimes, eager and lazy, for a call into a leaf of another module and of the file's own
 * module, and for a call made after a top-level `await`.
 *
 * @description
 * Fixture (written at run time): the base holds `secret.mjs` (`get()` returns "S"). A module mounted at `mnt` holds
 * `peer.mjs` (`get()` returns "P") and `q/w.mjs`, whose module path is `mnt.q.w`. The file's top level calls a leaf
 * through the host's api (kept on a global) and pushes the answer, or the error's code and the caller it names, to a log.
 * A call into the root module's `secret.get` is made as the module is added; a call into the file's own module's
 * `peer.get` is made as the file loads again (eager: a reload of `mnt.q.w`; lazy: its first load, `peer` already
 * loaded). Every step is awaited; no timers.
 * @module tests/vitests/suites/permissions/permissions-top-level-call-attribution
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "permissions-top-level-call-attribution");
const BASE = path.join(ROOT, "api");
const MOUNT = path.join(ROOT, "mnt");
const FILE = path.join(MOUNT, "q", "w.mjs");
const LOG = "__slothletTopLevelCallLog";
const HOST = "__slothletTopLevelCallHost";

/**
 * Builds the source of `q/w.mjs`: its top level runs `lines` to set `answer`, then logs it.
 * @param {string[]} lines - The top-level lines that set `answer`.
 * @returns {string} The file's source.
 */
function topLevel(lines) {
	return [
		`let answer;`,
		`try {`,
		...lines.map((line) => `\t${line}`),
		`} catch (error) {`,
		`\tconst named = /caller '([^']*)'/.exec(String(error?.message))?.[1] ?? null;`,
		`\tanswer = \`\${error?.code ?? String(error)}:\${named}\`;`,
		`}`,
		`globalThis.${LOG}.push(answer);`,
		`export function f() {`,
		`\treturn true;`,
		`}`,
		``
	].join("\n");
}

const DENIED = "PERMISSION_DENIED:mnt.q.w";

/**
 * The rule sets, each with the answer the top level's call gets under it.
 * @param {string} target - The rules' target.
 * @param {string} value - What the leaf returns.
 * @returns {Array<{name: string, rules: object[], expected: string}>} The rule sets.
 */
function ruleSets(target, value) {
	return [
		{ name: "no rule", rules: [], expected: value },
		{ name: "an allow rule on the module path", rules: [{ caller: "mnt.q.w", target, effect: "allow" }], expected: value },
		{ name: "a deny rule on the module path", rules: [{ caller: "mnt.q.w", target, effect: "deny" }], expected: DENIED },
		{ name: "a deny rule on mnt.**", rules: [{ caller: "mnt.**", target, effect: "deny" }], expected: DENIED },
		{ name: "a deny rule on its leaves alone", rules: [{ caller: "mnt.q.w.*", target, effect: "deny" }], expected: value }
	];
}

const rows = [];
for (const runtime of ["async", "live"]) {
	for (const mode of ["eager", "lazy"]) rows.push({ runtime, mode });
}

describe.each(rows)("a call a file's top level makes as it loads > $runtime / $mode", ({ runtime, mode }) => {
	let api;

	beforeEach(() => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(BASE, { recursive: true });
		mkdirSync(path.dirname(FILE), { recursive: true });
		writeFileSync(path.join(BASE, "secret.mjs"), `export function get() {\n\treturn "S";\n}\n`);
		writeFileSync(path.join(MOUNT, "peer.mjs"), `export function get() {\n\treturn "P";\n}\n`);
		globalThis[LOG] = [];
	});

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
		delete globalThis[HOST];
		delete globalThis[LOG];
		rmSync(ROOT, { recursive: true, force: true });
	});

	/**
	 * Writes `q/w.mjs`, builds the instance with the rules and mounts the module at `mnt`.
	 * @param {string} source - The file's source.
	 * @param {object[]} rules - The permission rules.
	 * @returns {Promise<void>}
	 */
	async function build(source, rules) {
		writeFileSync(FILE, source);
		api = await slothlet({ base: BASE, runtime, mode, silent: true, permissions: { mode: "on", rules } });
		globalThis[HOST] = api;
		await api.slothlet.api.add("mnt", MOUNT, { id: "mnt-mod" });
	}

	describe.each(ruleSets("secret.**", "S"))("into a leaf of another module, $name", ({ rules, expected }) => {
		it("is decided as the file's module path", async () => {
			await build(topLevel([`answer = await globalThis.${HOST}.secret.get();`]), rules);
			expect(await api.mnt.q.w.f()).toBe(true);
			expect(globalThis[LOG]).toEqual([expected]);
		});

		it("is decided as the file's module path after a top-level await", async () => {
			await build(topLevel([`await null;`, `answer = await globalThis.${HOST}.secret.get();`]), rules);
			expect(await api.mnt.q.w.f()).toBe(true);
			expect(globalThis[LOG]).toEqual([expected]);
		});
	});

	describe.each(ruleSets("mnt.peer.**", "P"))("into a leaf of its own module, $name", ({ rules, expected }) => {
		it("is decided as the file's module path", async () => {
			await build(topLevel([`answer = globalThis.${HOST}.mnt ? await globalThis.${HOST}.mnt.peer.get() : "none";`]), rules);
			if (mode === "eager") {
				// The eager build loads the file before `api.mnt` exists; the reload loads it again with `peer` in place.
				expect(globalThis[LOG]).toEqual(["none"]);
				await api.slothlet.api.reload("mnt.q.w");
				expect(globalThis[LOG].slice(1)).toEqual([expected]);
			} else {
				expect(await api.mnt.peer.get()).toBe("P");
				expect(await api.mnt.q.w.f()).toBe(true);
				expect(globalThis[LOG]).toEqual([expected]);
			}
		});
	});

	it("a leaf the top level calls runs as itself, not as the file", async () => {
		writeFileSync(
			path.join(BASE, "relay.mjs"),
			[`import { self } from "@cldmv/slothlet/runtime";`, `export async function get() {`, `\treturn self.secret.get();`, `}`, ``].join(
				"\n"
			)
		);
		await build(topLevel([`answer = await globalThis.${HOST}.relay.get();`]), [{ caller: "mnt.q.w", target: "secret.**", effect: "deny" }]);
		expect(await api.mnt.q.w.f()).toBe(true);
		expect(globalThis[LOG]).toEqual(["S"]);
	});
});
