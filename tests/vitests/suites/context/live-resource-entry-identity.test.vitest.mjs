/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/live-resource-entry-identity.test.vitest.mjs
 *	@Date: 2026-12-10T00:00:00-08:00 (1796889600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T15:08:00-08:00 (1796944080)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Whose code it is when module code enters an async resource of another run: its own leaf, its own
 * instance, and the maker's pin kept for the maker's own code.
 *
 * @description
 * A resource made by the host, or by a module's call (`job.make()` returning `new AsyncResource(...)`), is later used
 * by another module's code to run a function of its own. That code runs as its own call: it is the leaf it is, with
 * the entering call's caller, under that leaf's rules and no ceiling of the module that made the resource (a resource
 * a module's call returns reaches its holder as a stand-in of the module's value, apart from its own scope and binding
 * methods). A function the host runs through a resource a module made keeps the pin of the run the resource was made in, whether that run is open or has
 * returned. Another instance's code entering the resource, even with the very same files, is its own instance's code and
 * reads its own context (see CONTEXT-PROPAGATION.md, "`AsyncLocalStorage.snapshot()`, `bind()` and `AsyncResource` in
 * the live runtime"). The async runtime is the reference where the docs agree: its code enters outside the flow.
 *
 * A child process runs each frame setting, with Node's default async context and, where Node has the switch, with
 * `AsyncContextFrame` off.
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";

// Each block boots a child process in its beforeAll; under full-suite load that can pass the 10 s default.
vi.setConfig({ hookTimeout: 300000 });

const ROOT = path.join(process.cwd(), "tmp", "live-resource-entry-identity");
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

/**
 * The api and guest files of one fixture copy.
 * @param {string} copy - The copy's folder below the root.
 * @returns {void}
 */
function writeCopy(copy) {
	write(`${copy}/api/secret/secret.mjs`, ["export function read() {", '\treturn "secret";', "}"]);
	write(`${copy}/api/job/job.mjs`, [
		'import { context } from "@cldmv/slothlet/runtime";',
		'import { AsyncResource } from "node:async_hooks";',
		"export function who() {",
		"\treturn context.user ?? null;",
		"}",
		"// A resource made by the module's call, in whatever run the call is in.",
		"export function make() {",
		'\treturn new AsyncResource("job");',
		"}",
		"// The same module's own code through a resource it, or another instance's copy of it, made.",
		"export function use(resource) {",
		"\treturn resource.runInAsyncScope(() => context.user ?? null);",
		"}"
	]);
	write(`${copy}/guest/guest.mjs`, [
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
		"function inside(resource) {",
		"\treturn new Promise((resolve) => {",
		"\t\tconst out = {};",
		"\t\tresource.runInAsyncScope(() => {",
		"\t\t\tsetTimeout(() => {",
		"\t\t\t\tout.timer = read(() => context.user ?? null);",
		"\t\t\t\tresolve(out);",
		"\t\t\t}, 50);",
		"\t\t\tout.now = read(() => context.user ?? null);",
		'\t\t\tout.self = read(() => self.slothlet.metadata.self()?.path?.join(".") ?? null);',
		'\t\t\tout.caller = read(() => self.slothlet.metadata.caller()?.path?.join(".") ?? null);',
		"\t\t\t// A lazy node answers with a promise: settled at once, so a refusal is never left unhandled.",
		"\t\t\tout.secret = settle(read(() => self.secret.read()));",
		"\t\t});",
		"\t}).then(async (out) => ({ ...out, secret: await out.secret }));",
		"}",
		"export function direct(resource) {",
		"\treturn inside(resource);",
		"}",
		"export async function awaited(resource) {",
		"\tawait null;",
		"\treturn inside(resource);",
		"}",
		"export function timer(resource) {",
		"\treturn new Promise((resolve) => setTimeout(() => resolve(inside(resource)), 5));",
		"}",
		"// A closure of the module's own, for the host to run through a resource.",
		"export function closure() {",
		"\treturn () => context.user ?? null;",
		"}"
	]);
}

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	writeCopy("a");
	writeCopy("b");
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
		'const DENY_GUEST = [{ caller: "guest.**", target: "secret.**", effect: "deny" }];',
		"const RULES = {",
		'\tleafDenied: { mode: "on", rules: [{ caller: "guest.direct", target: "secret.**", effect: "deny" }] },',
		'\tleafAllowed: { mode: "on", policy: "deny", rules: [{ caller: "guest.direct", target: "**", effect: "allow" }] },',
		'\tmoduleDenied: { mode: "on", rules: [{ caller: "guest", target: "secret.**", effect: "deny" }] },',
		'\tguestDenied: { mode: "on", rules: DENY_GUEST }',
		"};",
		"const boot = async (copy, mode, runtime, permissions) => {",
		"\tconst api = await slothlet({ base: root + copy + '/api', mode, runtime, silent: true, permissions });",
		'\tawait api.slothlet.api.add("guest", root + copy + "/guest", { id: "guest" });',
		"\treturn api;",
		"};",
		"// A resource made in a run of `maker`'s instance (by the host, or by a module's call), the run left open or returned.",
		"const made = async (x, maker, run) => {",
		"\tlet resource;",
		"\tlet release;",
		"\tconst hold = new Promise((resolve) => (release = resolve));",
		'\tconst first = x.slothlet.context.run({ user: "root" }, async () => {',
		'\t\tresource = maker === "host" ? new AsyncResource("host") : await x.job.make();',
		'\t\tif (run === "open") await hold;',
		"\t});",
		'\tif (run === "returned") await first;',
		"\telse await tick();",
		"\treturn {",
		"\t\tresource,",
		"\t\tdone: async () => {",
		"\t\t\trelease();",
		"\t\t\tawait first;",
		"\t\t\tawait tick();",
		"\t\t}",
		"\t};",
		"};",
		"// The instance `y` entering the resource with its own code, in its own run.",
		"const entered = async (y, resource, entry, key) => {",
		"\tcurrent = key;",
		"\ttry {",
		'\t\tout[key] = await y.slothlet.context.run({ user: "visitor" }, () => y.guest[entry](resource));',
		"\t} catch (error) {",
		"\t\tout[key] = codeOf(error);",
		"\t}",
		"};",
		'const MODES = ["eager", "lazy"];',
		'const RUNTIMES = ["async", "live"];',
		"for (const mode of MODES)",
		"\tfor (const runtime of RUNTIMES) {",
		"\t\t// Exact-leaf rules.",
		"\t\tfor (const set of Object.keys(RULES))",
		'\t\t\tfor (const run of ["open", "returned"])',
		'\t\t\t\tfor (const maker of ["host", "module"])',
		'\t\t\t\t\tfor (const entry of ["direct", "awaited", "timer"]) {',
		"\t\t\t\t\t\tconst api = await boot('a', mode, runtime, RULES[set]);",
		"\t\t\t\t\t\tconst held = await made(api, maker, run);",
		"\t\t\t\t\t\tawait entered(api, held.resource, entry, `rules/${set}/${mode}/${runtime}/${run}/${maker}/${entry}`);",
		"\t\t\t\t\t\tawait held.done();",
		"\t\t\t\t\t\tawait api.slothlet.shutdown();",
		"\t\t\t\t\t}",
		"\t\t// A reload or a restart between making the resource and using it.",
		'\t\tfor (const change of ["reload", "restart"])',
		'\t\t\tfor (const maker of ["host", "module"])',
		'\t\t\t\tfor (const entry of ["direct", "timer"]) {',
		"\t\t\t\t\tconst api = await boot('a', mode, runtime, RULES.guestDenied);",
		'\t\t\t\t\tconst held = await made(api, maker, "returned");',
		"\t\t\t\t\tawait api.slothlet[change]();",
		"\t\t\t\t\t// A restart starts from the config: the module is added again.",
		'\t\t\t\t\tif (change === "restart") await api.slothlet.api.add("guest", root + "a/guest", { id: "guest" });',
		"\t\t\t\t\tawait entered(api, held.resource, entry, `${change}/${mode}/${runtime}/${maker}/${entry}`);",
		"\t\t\t\t\tawait held.done();",
		"\t\t\t\t\tawait api.slothlet.shutdown();",
		"\t\t\t\t}",
		"\t\t// Two instances: one's resource entered by the other's code, on files of their own or on the same files.",
		'\t\tfor (const files of ["apart", "same"])',
		'\t\t\tfor (const run of ["open", "returned"])',
		'\t\t\t\tfor (const maker of ["host", "module"])',
		'\t\t\t\t\tfor (const entry of ["direct", "timer"]) {',
		"\t\t\t\t\t\tconst x = await boot('a', mode, runtime, RULES.guestDenied);",
		"\t\t\t\t\t\tconst y = await boot(files === 'apart' ? 'b' : 'a', mode, runtime, RULES.guestDenied);",
		"\t\t\t\t\t\tconst held = await made(x, maker, run);",
		"\t\t\t\t\t\tawait entered(y, held.resource, entry, `${files}/${mode}/${runtime}/${run}/${maker}/${entry}`);",
		"\t\t\t\t\t\t// The other instance's copy of the module that made the resource, running its own code through it.",
		"\t\t\t\t\t\tcurrent = `${files}/${mode}/${runtime}/${run}/${maker}/${entry}:use`;",
		"\t\t\t\t\t\tout[current] = await y.slothlet.context.run({ user: 'visitor' }, () => y.job.use(held.resource));",
		"\t\t\t\t\t\t// The maker instance's own code through its resource, afterwards.",
		"\t\t\t\t\t\tout[`${files}/${mode}/${runtime}/${run}/${maker}/${entry}:maker`] = await held.resource.runInAsyncScope(() => x.job.who());",
		"\t\t\t\t\t\tawait held.done();",
		"\t\t\t\t\t\tawait y.slothlet.shutdown();",
		"\t\t\t\t\t\tawait x.slothlet.shutdown();",
		"\t\t\t\t\t}",
		"\t\t// The host running a module's closure through a resource a module's call made.",
		'\t\tfor (const run of ["open", "returned"]) {',
		"\t\t\tconst api = await boot('a', mode, runtime, RULES.guestDenied);",
		'\t\t\tconst held = await made(api, "module", run);',
		"\t\t\tconst closure = await api.guest.closure();",
		"\t\t\tcurrent = `closure/${mode}/${runtime}/${run}`;",
		"\t\t\tout[current] = await api.slothlet.context.run({ user: 'visitor' }, async () => held.resource.runInAsyncScope(closure));",
		"\t\t\tawait held.done();",
		"\t\t\tawait api.slothlet.shutdown();",
		"\t\t}",
		"\t}",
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
		timeout: 280000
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

const MODES = ["eager", "lazy"];
const RUNS = ["open", "returned"];
const MAKERS = ["host", "module"];
const ENTRIES = ["direct", "awaited", "timer"];
const LEAF_RULES = {
	// Only `guest.direct` is refused.
	leafDenied: { direct: "PERMISSION_DENIED", awaited: "secret", timer: "secret" },
	// Only `guest.direct` is allowed.
	leafAllowed: { direct: "secret", awaited: "PERMISSION_DENIED", timer: "PERMISSION_DENIED" },
	// A rule on the module's own node says nothing about its leaves.
	moduleDenied: { direct: "secret", awaited: "secret", timer: "secret" }
};

describe.each(FRAMES)("Context > module code entering a resource of another run > %s", (_label, flags) => {
	let result;

	beforeAll(() => {
		result = probe(flags);
	});

	describe.each(["leafDenied", "leafAllowed", "moduleDenied"])("exact-leaf rules (%s)", (set) => {
		const rows = MODES.flatMap((mode) =>
			RUNS.flatMap((run) => MAKERS.flatMap((maker) => ENTRIES.map((entry) => ({ mode, run, maker, entry }))))
		);

		it.each(rows)(
			"live: the entering leaf is the one the rule names ($mode, run $run, made by the $maker, entered $entry)",
			({ mode, run, maker, entry }) => {
				const key = `rules/${set}/${mode}/live/${run}/${maker}/${entry}`;
				expect(result[`${key}:unhandled`]).toBeUndefined();
				const row = result[key];
				expect(row.self).toBe(`guest.${entry}`);
				expect(row.caller).toBeNull();
				expect(row.secret).toBe(LEAF_RULES[set][entry]);
				expect(row.now).toBe("visitor");
			}
		);

		it.each(rows)(
			"async (reference): no refusal differs from the open run's ($mode, run $run, made by the $maker, entered $entry)",
			({ mode, run, maker, entry }) => {
				const key = `rules/${set}/${mode}/async/${run}/${maker}/${entry}`;
				expect(result[`${key}:unhandled`]).toBeUndefined();
				const row = result[key];
				expect(row.now).toBeNull();
				expect(row.timer).toBeNull();
				// The same code acts the same whichever way the resource was made and whether the run is open.
				const other = result[`rules/${set}/${mode}/async/${run}/${maker === "host" ? "module" : "host"}/${entry}`];
				expect(row.secret).toBe(other.secret);
				expect(row.self).toBe(other.self);
			}
		);
	});

	describe.each(MODES)("a reload or a restart between making and using (%s)", (mode) => {
		it.each(
			["reload", "restart"].flatMap((change) => MAKERS.flatMap((maker) => ["direct", "timer"].map((entry) => ({ change, maker, entry }))))
		)("live: its own code runs as its own call ($change, made by the $maker, entered $entry)", ({ change, maker, entry }) => {
			const key = `${change}/${mode}/live/${maker}/${entry}`;
			expect(result[`${key}:unhandled`]).toBeUndefined();
			expect(result[key]).toEqual({ now: "visitor", self: `guest.${entry}`, caller: null, secret: "PERMISSION_DENIED", timer: "visitor" });
		});

		it.each(
			["reload", "restart"].flatMap((change) => MAKERS.flatMap((maker) => ["direct", "timer"].map((entry) => ({ change, maker, entry }))))
		)("async (reference): its own code acts outside the run ($change, made by the $maker, entered $entry)", ({ change, maker, entry }) => {
			const key = `${change}/${mode}/async/${maker}/${entry}`;
			expect(result[`${key}:unhandled`]).toBeUndefined();
			expect(result[key]).toMatchObject({ now: null, timer: null, secret: "PERMISSION_DENIED" });
		});
	});

	describe.each(["apart", "same"])("two instances on %s files", (files) => {
		const rows = MODES.flatMap((mode) =>
			RUNS.flatMap((run) => MAKERS.flatMap((maker) => ["direct", "timer"].map((entry) => ({ mode, run, maker, entry }))))
		);

		it.each(rows)(
			"live: the other instance's code reads its own request's context ($mode, run $run, made by the $maker, entered $entry)",
			({ mode, run, maker, entry }) => {
				const key = `${files}/${mode}/live/${run}/${maker}/${entry}`;
				expect(result[`${key}:unhandled`]).toBeUndefined();
				expect(result[key]).toEqual({
					now: "visitor",
					self: `guest.${entry}`,
					caller: null,
					secret: "PERMISSION_DENIED",
					timer: "visitor"
				});
			}
		);

		it.each(rows)(
			"async (reference): the other instance's code reads its own instance's context ($mode, run $run, made by the $maker, entered $entry)",
			({ mode, run, maker, entry }) => {
				const key = `${files}/${mode}/async/${run}/${maker}/${entry}`;
				expect(result[`${key}:unhandled`]).toBeUndefined();
				expect(result[key]).toMatchObject({ now: null, timer: null, secret: "PERMISSION_DENIED" });
			}
		);

		it.each(rows)(
			"live: the other instance's copy of the maker's module reads its own request's context ($mode, run $run, made by the $maker, entered $entry)",
			({ mode, run, maker, entry }) => {
				expect(result[`${files}/${mode}/live/${run}/${maker}/${entry}:use`]).toBe("visitor");
			}
		);

		it.each(rows)(
			"async (reference): the other instance's copy of the maker's module reads its own instance's context ($mode, run $run, made by the $maker, entered $entry)",
			({ mode, run, maker, entry }) => {
				expect(result[`${files}/${mode}/async/${run}/${maker}/${entry}:use`]).toBeNull();
			}
		);

		it.each(rows)(
			"the maker instance's own code through its resource keeps the run ($mode, run $run, made by the $maker, entered $entry)",
			({ mode, run, maker, entry }) => {
				for (const runtime of ["async", "live"]) expect(result[`${files}/${mode}/${runtime}/${run}/${maker}/${entry}:maker`]).toBe("root");
			}
		);
	});

	describe.each(MODES.flatMap((mode) => RUNS.map((run) => ({ mode, run }))))(
		"the host running a module's closure through a module-made resource ($mode, run $run)",
		({ mode, run }) => {
			it.each(["async", "live"])("%s: the closure keeps the pin of the run the resource was made in", (runtime) => {
				expect(result[`closure/${mode}/${runtime}/${run}`]).toBe("root");
			});
		}
	);
});
