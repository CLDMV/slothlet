/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/live-resource-entry-after-run.test.vitest.mjs
 *	@Date: 2026-12-10T00:00:00-08:00 (1796889600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T00:00:00-08:00 (1796889600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Module code running its own function through an async resource made in a `run()` that has returned.
 *
 * @description
 * A resource made inside `run({ user: "root" }, …)` (by the host's code, or by a module's call in that run) is used
 * later by another module's code, in its own `run({ user: "visitor" }, …)`, to run a function of its own. On the live
 * runtime that code runs as its own call, with its own request's context, whether the run the resource was made in is
 * still open or has returned (see CONTEXT-PROPAGATION.md, "`AsyncLocalStorage.snapshot()`, `bind()` and `AsyncResource`
 * in the live runtime"); a timer it starts there runs in its own run too. On the async runtime the same code acts
 * outside the flow, with the instance's own context ("Code that enters another flow by itself"); those rows are the
 * reference that neither runtime hands it the other run's context. The resource's maker running its own code through
 * the resource afterwards still gets its run.
 *
 * Each row is entered directly, after an `await`, and from a timer of the module's call; eager and lazy; with the
 * permission system on and a rule refusing the entering module's leaves a target. A child process runs each frame
 * setting, with Node's default async context and, where Node has the switch, with `AsyncContextFrame` off.
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";

// Each block boots a child process in its beforeAll; under full-suite load that can pass the 10 s default.
vi.setConfig({ hookTimeout: 120000 });

const ROOT = path.join(process.cwd(), "tmp", "live-resource-entry-after-run");
const PROBE = path.join(ROOT, "probe.mjs");

/**
 * Write a fixture file, creating its folder.
 * @param {string} file - Path below the fixture root.
 * @param {string[]} lines - File contents, one line each.
 * @returns {void}
 */
function write(file, lines) {
	const target = path.join(ROOT, file);
	mkdirSync(path.dirname(target), { recursive: true });
	writeFileSync(target, lines.join("\n") + "\n");
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	write("api/secret/secret.mjs", ["export function read() {", '\treturn "secret";', "}"]);
	write("api/job/job.mjs", [
		'import { context } from "@cldmv/slothlet/runtime";',
		'import { AsyncResource } from "node:async_hooks";',
		"export function who() {",
		"\treturn context.user ?? null;",
		"}",
		"// A resource made by the module's call, in whatever run the call is in.",
		"export function make() {",
		'\treturn new AsyncResource("job");',
		"}"
	]);
	write("guest/guest.mjs", [
		'import { self, context } from "@cldmv/slothlet/runtime";',
		"const codeOf = (error) => error?.code ?? String(error);",
		"const read = (fn) => {",
		"\ttry {",
		"\t\treturn fn();",
		"\t} catch (error) {",
		"\t\treturn codeOf(error);",
		"\t}",
		"};",
		"const settle = async (value) => {",
		"\ttry {",
		"\t\treturn await value;",
		"\t} catch (error) {",
		"\t\treturn codeOf(error);",
		"\t}",
		"};",
		"// Its own function, run through the resource: what it reads there, and from a timer started there that fires after",
		"// the module's run has returned.",
		"function inside(resource, view) {",
		"\treturn new Promise((resolve) => {",
		"\t\tconst out = {};",
		"\t\tresource.runInAsyncScope(() => {",
		"\t\t\tsetTimeout(async () => {",
		"\t\t\t\tout.timer = read(() => context.user ?? null);",
		"\t\t\t\tout.timerView = await settle(read(() => view.job.who()));",
		"\t\t\t\tout.view = await settle(out.view);",
		"\t\t\t\tout.secret = await settle(out.secret);",
		"\t\t\t\tresolve(out);",
		"\t\t\t}, 50);",
		"\t\t\tout.now = read(() => context.user ?? null);",
		'\t\t\tout.self = read(() => self.slothlet.metadata.self()?.path?.join(".") ?? null);',
		"\t\t\t// A lazy node answers with a promise: settled now, so a refusal is never left unhandled.",
		"\t\t\tout.view = settle(read(() => view.job.who()));",
		"\t\t\tout.secret = settle(read(() => self.secret.read()));",
		"\t\t});",
		"\t});",
		"}",
		"export function direct(resource, view) {",
		"\treturn inside(resource, view);",
		"}",
		"export async function awaited(resource, view) {",
		"\tawait null;",
		"\treturn inside(resource, view);",
		"}",
		"export function timer(resource, view) {",
		"\treturn new Promise((resolve) => setTimeout(() => resolve(inside(resource, view)), 5));",
		"}"
	]);
	write("probe.mjs", [
		'import slothlet from "@cldmv/slothlet";',
		'import { AsyncResource } from "node:async_hooks";',
		'const root = new URL(".", import.meta.url).pathname;',
		"const tick = () => new Promise((resolve) => setTimeout(resolve, 5));",
		"const codeOf = (error) => error?.code ?? String(error);",
		"const out = {};",
		"let current = null;",
		"// A refusal nothing handled is noted against the row that was running.",
		'process.on("unhandledRejection", (error) => (out[current + ":unhandled"] ??= []).push(codeOf(error)));',
		'for (const mode of ["eager", "lazy"])',
		'\tfor (const runtime of ["async", "live"])',
		'\t\tfor (const run of ["open", "returned"])',
		'\t\t\tfor (const maker of ["host", "module"])',
		'\t\t\t\tfor (const entry of ["direct", "awaited", "timer"]) {',
		"\t\t\t\t\tconst api = await slothlet({",
		'\t\t\t\t\t\tbase: root + "api",',
		"\t\t\t\t\t\tmode,",
		"\t\t\t\t\t\truntime,",
		"\t\t\t\t\t\tsilent: true,",
		'\t\t\t\t\t\tpermissions: { mode: "on", rules: [{ caller: "guest.**", target: "secret.**", effect: "deny" }] }',
		"\t\t\t\t\t});",
		'\t\t\t\t\tawait api.slothlet.api.add("guest", root + "guest", { id: "guest" });',
		"\t\t\t\t\tlet resource;",
		"\t\t\t\t\tlet release;",
		"\t\t\t\t\tconst hold = new Promise((resolve) => (release = resolve));",
		'\t\t\t\t\tconst first = api.slothlet.context.run({ user: "root" }, async () => {',
		'\t\t\t\t\t\tresource = maker === "host" ? new AsyncResource("host") : await api.job.make();',
		'\t\t\t\t\t\tif (run === "open") await hold;',
		"\t\t\t\t\t});",
		'\t\t\t\t\tif (run === "returned") await first;',
		"\t\t\t\t\telse await tick();",
		"\t\t\t\t\tconst key = `${mode}/${runtime}/${run}/${maker}/${entry}`;",
		"\t\t\t\t\tcurrent = key;",
		"\t\t\t\t\ttry {",
		'\t\t\t\t\t\tout[key] = await api.slothlet.context.run.self({ user: "visitor" }, (view) => api.guest[entry](resource, view));',
		"\t\t\t\t\t} catch (error) {",
		"\t\t\t\t\t\tout[key] = codeOf(error);",
		"\t\t\t\t\t}",
		"\t\t\t\t\t// The maker's own code through its resource, afterwards.",
		"\t\t\t\t\tout[key + ':maker'] = await resource.runInAsyncScope(() => api.job.who());",
		"\t\t\t\t\trelease();",
		"\t\t\t\t\tawait first;",
		"\t\t\t\t\tawait tick();",
		"\t\t\t\t\tawait api.slothlet.shutdown();",
		"\t\t\t\t}",
		"console.log(JSON.stringify(out));"
	]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * Run the probe in a child process.
 * @param {string[]} nodeFlags - Flags for Node.
 * @returns {Record<string, *>} What each row saw.
 */
function probe(nodeFlags) {
	const result = spawnSync(process.execPath, [...nodeFlags, "--conditions=slothlet-dev", PROBE], {
		cwd: process.cwd(),
		env: process.env,
		encoding: "utf8",
		timeout: 120000
	});
	if (result.status !== 0) throw new Error(`probe failed (${result.status}): ${result.stderr}`);
	return JSON.parse(result.stdout.trim().split("\n").pop());
}

// Node 24 and later switch AsyncContextFrame off with this flag.
const FRAMES = process.allowedNodeEnvironmentFlags.has("--no-async-context-frame")
	? [
			["default async context", []],
			["AsyncContextFrame off", ["--no-async-context-frame"]]
		]
	: [["default async context", []]];

const ROWS = ["eager", "lazy"].flatMap((mode) =>
	["open", "returned"].flatMap((run) =>
		["host", "module"].flatMap((maker) => ["direct", "awaited", "timer"].map((entry) => ({ mode, run, maker, entry })))
	)
);

describe.each(FRAMES)("Context > a resource of another run, used by module code > %s", (_label, flags) => {
	let result;

	beforeAll(() => {
		result = probe(flags);
	});

	it.each(ROWS)(
		"live: its own code runs as its own call in its own run ($mode, run $run, made by the $maker, entered $entry)",
		({ mode, run, maker, entry }) => {
			expect(result[`${mode}/live/${run}/${maker}/${entry}:unhandled`]).toBeUndefined();
			expect(result[`${mode}/live/${run}/${maker}/${entry}`]).toEqual({
				now: "visitor",
				// The entering module's own leaf, never the maker's. Through a resource a module's call made, with the
				// permission system on, `metadata.self()` names the module's root node rather than the leaf (as it does while
				// the run is still open).
				self: maker === "host" ? `guest.${entry}` : expect.stringMatching(/^guest(\.|$)/),
				view: "visitor",
				secret: "PERMISSION_DENIED",
				timer: "visitor",
				timerView: "visitor"
			});
		}
	);

	it.each(ROWS)(
		"async (reference): its own code acts outside the other run ($mode, run $run, made by the $maker, entered $entry)",
		({ mode, run, maker, entry }) => {
			expect(result[`${mode}/async/${run}/${maker}/${entry}:unhandled`]).toBeUndefined();
			const row = result[`${mode}/async/${run}/${maker}/${entry}`];
			expect(row.now).toBeNull();
			expect(row.timer).toBeNull();
			expect(row.secret).toBe("PERMISSION_DENIED");
		}
	);

	it.each(ROWS)(
		"the maker's own code through its resource afterwards still gets its run ($mode, run $run, made by the $maker, entered $entry)",
		({ mode, run, maker, entry }) => {
			for (const runtime of ["async", "live"]) expect(result[`${mode}/${runtime}/${run}/${maker}/${entry}:maker`]).toBe("root");
		}
	);
});
