/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-top-level-reload-records.test.vitest.mjs
 *	@Date: 2026-12-19T15:58:03-08:00 (1797724683)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T16:10:30-08:00 (1797725430)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What slothlet records about the sources an instance's files load from stays as many records as the
 * instance has files however often it fully reloads, a reload that fails included, and goes when the instance shuts
 * down; a function a file's top level kept in the first load keeps its definer's standing through it all
 * (docs/PERMISSIONS.md, "File-level code has its own permission path"; #1716). Both runtimes, eager and lazy, with no
 * rule and under a deny rule on the file's module path.
 *
 * @description
 * The records are kept by slothlet's load hook, which sees the files Node itself loads: each row runs in a process of
 * its own (`node --conditions=slothlet-dev`), which builds the instance, reloads it and prints what it saw.
 * Fixture (written at run time): the base holds `secret.mjs` (`get()` returns "S") and `store.mjs` (`run(fn)` calls
 * `fn()`). A module mounted at `mnt` holds `q/w.mjs` (module path `mnt.q.w`), whose top level keeps, on a global, a
 * function calling `secret.get` through the host's api (kept on a global). The instance reloads four times; a failed
 * reload is made by writing a syntax error into `store.mjs` and put right by writing it back. Another row changes
 * `q/w.mjs` before each of 16 full reloads. Every step is awaited; no timers.
 * @module tests/vitests/suites/permissions/permissions-top-level-reload-records
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const ROOT = path.join(process.cwd(), "tmp", "permissions-top-level-reload-records");
const BASE = path.join(ROOT, "api");
const MOUNT = path.join(ROOT, "mnt");
const FILE = path.join(MOUNT, "q", "w.mjs");
const HOST = "__slothletReloadRecordsHost";
const KEPT = "__slothletReloadRecordsKept";
const STORE = `export function run(fn) {\n\treturn fn();\n}\n`;

const SOURCE = [
	`const H = globalThis.${HOST};`,
	`globalThis.${KEPT} ??= () => H.secret.get();`,
	`export function f() {`,
	`\treturn true;`,
	`}`,
	``
].join("\n");

const sets = [
	{ name: "no rule", rules: [], fired: "S" },
	{
		name: "a deny rule on the file's module path",
		rules: [{ caller: "mnt.q.w", target: "secret.**", effect: "deny" }],
		fired: "PERMISSION_DENIED:mnt.q.w"
	}
];

/**
 * Builds the instance in a process of its own, where Node loads the files through slothlet's hook, and reports the
 * number of source records (over what the process held before) after the build, after each of four full reloads, after
 * a reload that fails and after the one that follows it, and after shutdown, with what the kept function answered.
 * @param {string} runtime - The runtime.
 * @param {string} mode - The mode.
 * @param {object[]} rules - The permission rules.
 * @param {boolean} [changes=false] - Instead, change `q/w.mjs` before each of 16 full reloads, and report what the kept
 *   function answers after the 15th and after the 16th (`changed`).
 * @returns {object} What the process saw.
 */
function inOwnProcess(runtime, mode, rules, changes = false) {
	const script = `
		import { writeFileSync } from "node:fs";
		import slothlet from "@cldmv/slothlet";
		import { recordedScriptCount } from "#helpers/instance-imports";
		const settle = async (fn) => {
			try {
				return await fn();
			} catch (error) {
				return \`\${error?.code ?? String(error)}:\${/caller '([^']*)'/.exec(String(error?.message))?.[1] ?? null}\`;
			}
		};
		const start = recordedScriptCount();
		const count = () => recordedScriptCount() - start;
		const api = await slothlet({ base: ${JSON.stringify(BASE)}, runtime: ${JSON.stringify(runtime)}, mode: ${JSON.stringify(mode)}, silent: true, permissions: { mode: "on", rules: ${JSON.stringify(rules)} } });
		globalThis.${HOST} = api;
		const loaded = async () => {
			await api.mnt.q.w.f();
			await api.store.run(() => 1);
		};
		await api.slothlet.api.add("mnt", ${JSON.stringify(MOUNT)}, { id: "mnt-mod" });
		await loaded();
		const kept = globalThis.${KEPT};
		if (${JSON.stringify(changes)}) {
			const changed = [];
			for (let i = 1; i <= 16; i++) {
				writeFileSync(${JSON.stringify(FILE)}, ${JSON.stringify(SOURCE)} + "// " + i + "\\n");
				await api.slothlet.reload();
				await loaded();
				if (i >= 15) changed.push([await settle(() => kept()), await settle(() => api.store.run(kept))]);
			}
			await api.slothlet.shutdown();
			process.stdout.write("RESULT " + JSON.stringify({ changed }) + "\\n");
			process.exit(0);
		}
		const seen = { built: count(), reloads: [] };
		for (let i = 0; i < 4; i++) {
			await api.slothlet.reload();
			await loaded();
			seen.reloads.push(count());
		}
		seen.afterReloads = [await settle(() => kept()), await settle(() => api.store.run(kept))];
		writeFileSync(${JSON.stringify(path.join(BASE, "store.mjs"))}, "export function run(fn) {\\n\\treturn fn(;\\n}\\n");
		seen.failed = await settle(async () => (await api.slothlet.reload(), "ok"));
		seen.afterFailed = count();
		writeFileSync(${JSON.stringify(path.join(BASE, "store.mjs"))}, ${JSON.stringify(STORE)});
		await api.slothlet.reload();
		await loaded();
		seen.afterFixed = count();
		seen.afterFixedCalls = [await settle(() => kept()), await settle(() => api.store.run(kept))];
		await api.slothlet.shutdown();
		seen.afterShutdown = count();
		process.stdout.write("RESULT " + JSON.stringify(seen) + "\\n");
	`;
	const child = spawnSync(process.execPath, ["--conditions=slothlet-dev", "--input-type=module", "-e", script], {
		cwd: process.cwd(),
		encoding: "utf8"
	});
	const line = String(child.stdout)
		.split("\n")
		.find((text) => text.startsWith("RESULT "));
	if (!line) throw new Error(`no result: ${child.stderr}`);
	return JSON.parse(line.slice("RESULT ".length));
}

const rows = [];
for (const runtime of ["async", "live"]) {
	for (const mode of ["eager", "lazy"]) rows.push({ runtime, mode });
}

describe.each(rows)("the records of an instance's sources across full reloads > $runtime / $mode", ({ runtime, mode }) => {
	beforeEach(() => {
		rmSync(ROOT, { recursive: true, force: true });
		mkdirSync(BASE, { recursive: true });
		mkdirSync(path.dirname(FILE), { recursive: true });
		writeFileSync(path.join(BASE, "secret.mjs"), `export function get() {\n\treturn "S";\n}\n`);
		writeFileSync(path.join(BASE, "store.mjs"), STORE);
		writeFileSync(FILE, SOURCE);
	});

	afterEach(() => {
		rmSync(ROOT, { recursive: true, force: true });
	});

	it.each(sets)("stay as many through four full reloads and a failed one, and go at shutdown, $name", ({ rules, fired }) => {
		const seen = inOwnProcess(runtime, mode, rules);
		expect(seen.built).toBeGreaterThan(0);
		expect(seen.reloads).toEqual([seen.built, seen.built, seen.built, seen.built]);
		expect(seen.afterReloads).toEqual([fired, fired]);
		expect(seen.failed).not.toBe("ok");
		expect(seen.afterFailed).toBe(seen.built);
		expect(seen.afterFixed).toBe(seen.built);
		expect(seen.afterFixedCalls).toEqual([fired, fired]);
		expect(seen.afterShutdown).toBe(0);
	});

	// The newest 16 different sources of a file are kept: a copy whose source has dropped out is no longer told from the
	// file's code, and its calls are refused.
	it.each(sets)("a kept function keeps its standing while its source is among the newest 16 of its file, $name", ({ rules, fired }) => {
		const { changed } = inOwnProcess(runtime, mode, rules, true);
		expect(changed).toEqual([
			[fired, fired],
			["PERMISSION_DENIED:null", "PERMISSION_DENIED:null"]
		]);
	});
});
