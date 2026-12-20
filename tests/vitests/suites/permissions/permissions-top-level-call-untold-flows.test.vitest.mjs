/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-top-level-call-untold-flows.test.vitest.mjs
 *	@Date: 2026-12-19T21:36:56-08:00 (1797745016)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T21:43:13-08:00 (1797745393)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Deep calls (past 1024 frames of the host's code) made while a file loads, where the live runtime cannot
 * carry its own flows across an `await` (#1716).
 *
 * @description
 * Fixture `api_test_load_flow_run_browser`: `secret.get()` returns "S"; `q/w.mjs`'s top level waits at a gate the test
 * holds, then calls `secret.get` through a host function 1100 frames deep and logs the answer (or the error's code and
 * the caller it names). Every instance is lazy, live, with permissions on and no rules.
 *
 * - A load started between a restart's teardown of the instance's context and its rebuild runs bare: nothing tells its
 *   code's flow, so the file's deep call after the restart is refused. The load is started from an enumerable getter of
 *   the instance's context, which the restart's rebuild reads in that window.
 * - In a Node process whose `v8.promiseHooks.createHook` was taken away before slothlet loaded, each load runs in a flow
 *   of `AsyncLocalStorage`: the host's own deep call while the load waits is the host's, with or without a `run()` of the
 *   host's open, and the file's own deep call is refused, as with promise hooks.
 *
 * Every step waits on a gate the test opens; no timers.
 *
 * @module tests/vitests/suites/permissions/permissions-top-level-call-untold-flows
 */

import path from "node:path";
import { spawnSync } from "node:child_process";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = path.join(process.cwd(), "api_tests", "api_test_load_flow_run_browser", "api");
const HELD = "__slothletLoadFlowRun";
const REFUSED = "PERMISSION_DENIED:null";

describe("a deep call a file makes as it loads, where nothing tells the load's flow", () => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
		delete globalThis[HELD];
	});

	it("is refused for a load started while a restart rebuilds the instance's context", async () => {
		let open;
		let parked;
		const waiting = new Promise((resolve) => (parked = resolve));
		const held = { parked, gate: new Promise((resolve) => (open = resolve)), deep: null, log: [] };
		held.deep = (depth) => (depth > 0 ? held.deep(depth - 1) : api.secret.get());
		globalThis[HELD] = held;
		let armed = false;
		let load = null;
		const context = {};
		// Read when the instance copies its context: on the restart, after the old context's teardown and before the new
		// one is set up.
		Object.defineProperty(context, "probe", {
			enumerable: true,
			get() {
				if (armed) {
					armed = false;
					load = api.q.w.f();
				}
				return "probe";
			}
		});
		api = await slothlet({ base: BASE, mode: "lazy", runtime: "live", silent: true, context, permissions: { mode: "on", rules: [] } });
		armed = true;
		await api.slothlet.restart();
		expect(load).not.toBeNull();
		await waiting;
		open();
		expect(await load).toBe(true);
		expect(held.log).toEqual([REFUSED]);
	});
});

/**
 * The child process: takes `createHook` off `v8.promiseHooks`, loads slothlet, and for a scenario ("bare" or "run")
 * builds the fixture, starts the file's load, and while the file waits at its gate makes the host's own deep call (in a
 * `run()` of the host's that is still waiting when the gate opens, for "run"). Prints the host's answer and the file's.
 * @type {string}
 */
const CHILD = [
	`const promiseHooks = process.getBuiltinModule("node:v8").promiseHooks;`,
	`delete promiseHooks.createHook;`,
	`if (typeof promiseHooks.createHook === "function") throw new Error("createHook still in place");`,
	`const { default: slothlet } = await import("@cldmv/slothlet");`,
	`const [base, scenario] = JSON.parse(process.argv[process.argv.length - 1]);`,
	`const named = (error) => \`\${error?.code ?? String(error)}:\${/caller '([^']*)'/.exec(String(error?.message))?.[1] ?? null}\`;`,
	`let open;`,
	`let parked;`,
	`const waiting = new Promise((resolve) => (parked = resolve));`,
	`let api;`,
	`const held = { parked, gate: new Promise((resolve) => (open = resolve)), log: [] };`,
	`held.deep = (depth) => (depth > 0 ? held.deep(depth - 1) : api.secret.get());`,
	`globalThis.__slothletLoadFlowRun = held;`,
	`api = await slothlet({ base, mode: "lazy", runtime: "live", silent: true, permissions: { mode: "on", rules: [] } });`,
	`const out = { scenario };`,
	`try {`,
	`\tout.first = await api.secret.get();`,
	`\tconst call = async () => {`,
	`\t\ttry {`,
	`\t\t\treturn await held.deep(1100);`,
	`\t\t} catch (error) {`,
	`\t\t\treturn named(error);`,
	`\t\t}`,
	`\t};`,
	`\tconst load = api.q.w.f();`,
	`\tawait waiting;`,
	`\tif (scenario === "run") {`,
	`\t\tlet release;`,
	`\t\tconst runGate = new Promise((resolve) => (release = resolve));`,
	`\t\tconst running = api.slothlet.context.run({ tag: "host" }, async () => {`,
	`\t\t\tconst answer = call();`,
	`\t\t\tawait runGate;`,
	`\t\t\treturn answer;`,
	`\t\t});`,
	`\t\topen();`,
	`\t\tout.loaded = await load;`,
	`\t\trelease();`,
	`\t\tout.host = await running;`,
	`\t} else {`,
	`\t\tout.host = await call();`,
	`\t\topen();`,
	`\t\tout.loaded = await load;`,
	`\t}`,
	`\tout.file = held.log;`,
	`} finally {`,
	`\tawait api.slothlet.shutdown();`,
	`}`,
	`process.stdout.write("RESULT " + JSON.stringify(out) + "\\n");`
].join("\n");

describe("a deep call while a file loads, in Node with no promise hooks", () => {
	it.each(["bare", "run"])("the host's is the host's and the file's is refused, host call %s", (scenario) => {
		const child = spawnSync(
			process.execPath,
			["--conditions=slothlet-dev", "--input-type=module", "-e", CHILD, JSON.stringify([BASE, scenario])],
			{ cwd: process.cwd(), encoding: "utf8", timeout: 120000 }
		);
		const line = String(child.stdout)
			.split("\n")
			.find((text) => text.startsWith("RESULT "));
		if (!line) throw new Error(`no result (${child.status}): ${child.stderr}`);
		expect(JSON.parse(line.slice("RESULT ".length))).toEqual({ scenario, first: "S", loaded: true, host: "S", file: [REFUSED] });
	});
});
