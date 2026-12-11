/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/run/adopted-resource-timer-run.test.vitest.mjs
 *	@Date: 2026-12-10T14:56:00-08:00 (1796943360)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-10T17:30:00-08:00 (1796952600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Work a run's module code begins inside a resource the host adopted counts for that run (#1277).
 *
 * @description
 * Module code that enters a resource the host made (`res.runInAsyncScope()`) is code that entered a flow by itself. The
 * timers it starts there are work of the run the code came from: the run's copy stays open until they have fired, so a
 * view of that run it uses acts for that run even after `run()` returned, and the run closes once they are done. They
 * never count for the flow it entered (the host's run the resource was made in), and code that came from no run keeps
 * no run open.
 *
 * Each case runs in a child process with Node's default async context and, where Node has the switch, with
 * `AsyncContextFrame` off, on an eager and a lazy instance. The timers fire at least 60 ms after `run()` returned.
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { describe, it, expect, beforeAll, afterAll } from "vitest";

const ROOT = path.join(process.cwd(), "tmp", "adopted-resource-timer-run");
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
	write("api/data/data.mjs", ['export const mark = "instance";']);
	write("api/job/job.mjs", [
		'import { context } from "@cldmv/slothlet/runtime";',
		"export function who() {",
		"\treturn context.user ?? null;",
		"}",
		"export function record() {",
		'\tglobalThis.__timerRun.push(["job", context.user ?? null]);',
		"}"
	]);
	write("intruder/intruder.mjs", [
		'import { self } from "@cldmv/slothlet/runtime";',
		"const log = (tag, value) => globalThis.__timerRun.push([tag, value ?? null]);",
		"const codeOf = (error) => error?.code ?? String(error);",
		"// What the module's code hands Node from inside the host's resource: the first thing it does there is a timer.",
		"function schedule(record, read, view) {",
		"\tsetTimeout(record, 60);",
		"\tsetTimeout(() => record(), 70);",
		"\tsetTimeout(() => self.job.record(), 80);",
		"\tsetTimeout(() => {",
		"\t\ttry {",
		'\t\t\tlog("mark", view.data.mark);',
		"\t\t} catch (error) {",
		'\t\t\tlog("mark", codeOf(error));',
		"\t\t}",
		"\t}, 90);",
		"\tsetTimeout(() => {",
		"\t\ttry {",
		"\t\t\tread();",
		'\t\t\tlog("deny", "ok");',
		"\t\t} catch (error) {",
		'\t\t\tlog("deny", codeOf(error));',
		"\t\t}",
		"\t}, 100);",
		"}",
		"// Enters the host's resource: at once, after an await, or from a timer of its own.",
		"export function enter(resource, view, shape) {",
		"\tconst record = self.job.record;",
		"\tconst read = self.secret.read;",
		"\tconst run = () => schedule(record, read, view);",
		'\tif (shape === "await") resource.runInAsyncScope(async () => { await null; run(); });',
		'\telse if (shape === "timer") setTimeout(() => resource.runInAsyncScope(run), 5);',
		"\telse resource.runInAsyncScope(run);",
		"}",
		"// One timer started inside the resource: what the view says it acts for when it fires.",
		"export function who3(resource, view, sink) {",
		"\tresource.runInAsyncScope(() => {",
		"\t\tsetTimeout(() => {",
		"\t\t\ttry {",
		"\t\t\t\tsink.push(view.job.who());",
		"\t\t\t} catch (error) {",
		'\t\t\t\tsink.push("error:" + codeOf(error));',
		"\t\t\t}",
		"\t\t}, 60);",
		"\t});",
		"}",
		"// An interval started inside the resource.",
		"export function interval(resource, view) {",
		"\tlet id;",
		'\tresource.runInAsyncScope(() => { id = setInterval(() => log("tick", view.data.mark), 20); });',
		"\treturn id;",
		"}"
	]);
	write("probe.mjs", [
		'import slothlet from "@cldmv/slothlet";',
		'import { AsyncResource } from "node:async_hooks";',
		'const root = new URL(".", import.meta.url).pathname;',
		"const mode = process.argv[2];",
		"const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));",
		"process.setUncaughtExceptionCaptureCallback((error) => globalThis.__timerRun?.push(['error', String(error?.code ?? error)]));",
		"async function make() {",
		"\tconst api = await slothlet({",
		"\t\tbase: root + 'api',",
		"\t\tmode,",
		"\t\tsilent: true,",
		'\t\tpermissions: { mode: "on", rules: [{ caller: "intruder.**", target: "secret.**", effect: "deny" }] }',
		"\t});",
		'\tawait api.slothlet.api.add("intruder", root + "intruder", { id: "intruder" });',
		"\t// A lazy instance loads a node when it is first read: load them before the cases.",
		"\tglobalThis.__timerRun = [];",
		"\tawait api.secret.read();",
		"\tawait api.data.mark;",
		"\tawait api.job.record();",
		"\tawait api.job.who();",
		"\tawait api.intruder.interval;",
		"\treturn api;",
		"}",
		"// The host's resource, made in a run that has ended.",
		"async function hostResource(api) {",
		"\tlet resource;",
		'\tconst rootView = await api.slothlet.context.run.self({ user: "root" }, (view) => {',
		'\t\tview.data.mark = "root";',
		'\t\tresource = new AsyncResource("host");',
		"\t\treturn view;",
		"\t});",
		"\treturn { resource, rootView };",
		"}",
		"const out = {};",
		"// Entered from a run: at once, after an await, from a timer.",
		'for (const shape of ["sync", "await", "timer"]) {',
		"\tconst api = await make();",
		"\tconst { resource, rootView } = await hostResource(api);",
		"\tglobalThis.__timerRun = [];",
		'\tconst view = await api.slothlet.context.run.self({ user: "mallory" }, (view) => {',
		'\t\tview.data.mark = "run";',
		"\t\tapi.intruder.enter(resource, view, shape);",
		"\t\treturn view;",
		"\t});",
		"\t// run() has returned; the timers have not fired.",
		"\tconst early = {};",
		"\tawait wait(30);",
		"\tearly.run = await view.job.who();",
		"\tearly.host = await rootView.job.who();",
		"\tawait wait(250);",
		"\tout[shape] = { fired: globalThis.__timerRun, early, late: await view.job.who() };",
		"\tawait api.slothlet.shutdown();",
		"}",
		"// Entered from no run: the host's run has ended, nothing is running.",
		"{",
		"\tconst api = await make();",
		"\tconst { resource, rootView } = await hostResource(api);",
		"\tglobalThis.__timerRun = [];",
		"\tapi.intruder.enter(resource, api, 'sync');",
		"\tawait wait(30);",
		"\tconst early = { host: await rootView.job.who() };",
		"\tawait wait(250);",
		"\tout.bare = { fired: globalThis.__timerRun, early };",
		"\tawait api.slothlet.shutdown();",
		"}",
		"// An interval inside the resource keeps the run open until it is cleared.",
		"{",
		"\tconst api = await make();",
		"\tconst { resource } = await hostResource(api);",
		"\tglobalThis.__timerRun = [];",
		"\tlet id;",
		'\tconst view = await api.slothlet.context.run.self({ user: "mallory" }, (view) => {',
		'\t\tview.data.mark = "run";',
		"\t\tid = api.intruder.interval(resource, view);",
		"\t\treturn view;",
		"\t});",
		"\tawait wait(150);",
		"\tconst open = await view.job.who();",
		"\tclearInterval(id);",
		"\tconst ticks = globalThis.__timerRun.length;",
		"\tawait wait(150);",
		"\tout.interval = { open, ticks, after: globalThis.__timerRun.length, closed: await view.job.who() };",
		"\tawait api.slothlet.shutdown();",
		"}",
		"// Two entries in one synchronous stretch: each timer is its own run's.",
		"{",
		"\tconst api = await make();",
		"\tconst { resource } = await hostResource(api);",
		"\tconst sink = [];",
		'\tconst p = api.slothlet.context.run.self({ user: "mallory" }, (view) => (api.intruder.who3(resource, view, sink), view));',
		'\tconst q = api.slothlet.context.run.self({ user: "eve" }, (view) => (api.intruder.who3(resource, view, sink), view));',
		"\tconst [vp, vq] = await Promise.all([p, q]);",
		"\tawait wait(30);",
		"\tconst early = [await vp.job.who(), await vq.job.who()];",
		"\tawait wait(250);",
		"\tout.twoRuns = { sink, early, late: [await vp.job.who(), await vq.job.who()] };",
		"\tawait api.slothlet.shutdown();",
		"}",
		"// A top-level entry, then an entry from eve's run in the same stretch.",
		"{",
		"\tconst api = await make();",
		"\tconst { resource } = await hostResource(api);",
		"\tconst sink = [];",
		"\tapi.intruder.who3(resource, api, sink);",
		'\tconst q = api.slothlet.context.run.self({ user: "eve" }, (view) => (api.intruder.who3(resource, view, sink), view));',
		"\tconst vq = await q;",
		"\tawait wait(30);",
		"\tconst early = await vq.job.who();",
		"\tawait wait(250);",
		"\tout.topThenRun = { sink, early, late: await vq.job.who() };",
		"\tawait api.slothlet.shutdown();",
		"}",
		"console.log(JSON.stringify(out));"
	]);
});

afterAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
});

/**
 * Run the probe in a child process.
 * @param {string[]} nodeFlags - Flags for Node.
 * @param {string} mode - The instance's mode.
 * @returns {Record<string, *>} What each case saw.
 */
function probe(nodeFlags, mode) {
	const result = spawnSync(process.execPath, [...nodeFlags, "--conditions=slothlet-dev", PROBE, mode], {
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
const CONFIGS = FRAMES.flatMap(([label, flags]) => ["eager", "lazy"].map((mode) => ({ label, flags, mode })));

// The timer handed the view's node, a closure over that node, the stand-in's own `self`, the run's world read through the
// view, and the denied node the run's code captured.
const FIRED = [
	["job", "mallory"],
	["job", "mallory"],
	["job", null],
	["mark", "run"],
	["deny", "PERMISSION_DENIED"]
];

describe.each(CONFIGS)("Run > work begun inside a resource the host adopted > $label, $mode", ({ flags, mode }) => {
	let result;

	beforeAll(() => {
		result = probe(flags, mode);
	}, 120000);

	it.each(["sync", "await", "timer"])("a timer started there (%s) fires for the run it came from, after run() returned", (shape) => {
		expect(result[shape].fired).toEqual(FIRED);
	});

	it.each(["sync", "await", "timer"])("the run stays open until the timers (%s) have fired, then closes", (shape) => {
		// 30 ms after run() returned the copy is still there; once the last timer has fired it is gone.
		expect(result[shape].early.run).toBe("mallory");
		expect(result[shape].late).toBeNull();
	});

	it.each(["sync", "await", "timer"])("the host's own ended run is not extended by the module's timers (%s)", (shape) => {
		expect(result[shape].early.host).toBeNull();
	});

	it("code that came from no run acts for none, and keeps no run open", () => {
		expect(result.bare.fired).toEqual([
			["job", null],
			["job", null],
			["job", null],
			["mark", "instance"],
			["deny", "PERMISSION_DENIED"]
		]);
		expect(result.bare.early.host).toBeNull();
	});

	it("an interval started there keeps the run open until it is cleared", () => {
		expect(result.interval.open).toBe("mallory");
		expect(result.interval.ticks).toBeGreaterThanOrEqual(3);
		expect(result.interval.after).toBe(result.interval.ticks);
		expect(result.interval.closed).toBeNull();
	});

	it("two entries in one synchronous stretch each act for their own run, and both runs close", () => {
		expect(result.twoRuns.sink).toEqual(["mallory", "eve"]);
		expect(result.twoRuns.early).toEqual(["mallory", "eve"]);
		expect(result.twoRuns.late).toEqual([null, null]);
	});

	it("a top-level entry followed by an entry from a run in the same stretch keeps that run open", () => {
		expect(result.topThenRun.sink).toEqual([null, "eve"]);
		expect(result.topThenRun.early).toBe("eve");
		expect(result.topThenRun.late).toBeNull();
	});
});
