/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/browser/load-flow-run.browser.test.vitest.mjs
 *	@Date: 2026-12-19T21:00:16-08:00 (1797742816)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T21:43:12-08:00 (1797745392)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A file's own call past 1024 frames of the host's code, made after its load resumed from an `await` while
 * a `run()` the host opened meanwhile is still waiting, is refused in a real browser (#1716).
 *
 * @description
 * Fixture `api_test_load_flow_run_browser`: `secret.get()` returns "S"; `q/w.mjs`'s top level waits at a gate the test
 * holds, then calls `secret.get` through a host function 1100 frames deep and logs the answer. The browser carries no
 * flow across an `await`, so nothing tells the file's code apart from the run's when the load resumes: the call is
 * refused whatever the rules, as it is with no run open, and so is the host's own deep call while the load waits.
 * Every step waits on a gate the test opens; no timers.
 *
 * @module tests/browser/load-flow-run.browser
 */

import { describe, it, expect, afterEach } from "vitest";
import { env } from "./helpers/browser-env.mjs";

const FIXTURE = "api_tests/api_test_load_flow_run_browser";
const FILES = ["secret.mjs", "q/w.mjs"];
const HELD = "__slothletLoadFlowRun";
const REFUSED = "PERMISSION_DENIED:null";

/**
 * Compose the fixture, lazy and live, with permissions on and no rules, and hold the file's gate.
 * @returns {Promise<{api: object, held: object, open: Function, parked: Promise<void>}>} The api and the gate.
 */
async function boot() {
	let open;
	let parked;
	const waiting = new Promise((resolve) => (parked = resolve));
	const api = await env.compose({
		fixture: FIXTURE,
		root: "api",
		files: FILES,
		options: { mode: "lazy", runtime: "live", permissions: { mode: "on", rules: [] } }
	});
	const deep = (depth) => (depth > 0 ? deep(depth - 1) : api.secret.get());
	const held = { parked, gate: new Promise((resolve) => (open = resolve)), deep, log: [] };
	globalThis[HELD] = held;
	return { api, held, open, parked: waiting };
}

describe("browser: a file's deep call after its load resumes", () => {
	afterEach(() => {
		delete globalThis[HELD];
	});

	it("is refused with no run open", async () => {
		const { api, held, open, parked } = await boot();
		try {
			const load = api.q.w.f();
			await parked;
			open();
			expect(await load).toBe(true);
			expect(held.log).toEqual([REFUSED]);
		} finally {
			await api.shutdown();
		}
	});

	it("is refused while a run the host opened as the load waited is still waiting", async () => {
		const { api, held, open, parked } = await boot();
		let release;
		const runGate = new Promise((resolve) => (release = resolve));
		try {
			const load = api.q.w.f();
			await parked;
			const running = api.slothlet.context.run({ tag: "host" }, async () => {
				await runGate;
				return "ran";
			});
			open();
			expect(await load).toBe(true);
			release();
			expect(await running).toBe("ran");
			expect(held.log).toEqual([REFUSED]);
		} finally {
			release();
			await api.shutdown();
		}
	});

	// Nothing tells the host's flow from the load's either: the host's own deep call while the load waits is refused too.
	it("refuses the host's own deep call while the load waits", async () => {
		const { api, held, open, parked } = await boot();
		try {
			expect(await api.secret.get()).toBe("S");
			const load = api.q.w.f();
			await parked;
			let answer;
			try {
				answer = await held.deep(1100);
			} catch (error) {
				const named = /caller '([^']*)'/.exec(String(error?.message))?.[1] ?? null;
				answer = `${error?.code ?? String(error)}:${named}`;
			}
			open();
			expect(await load).toBe(true);
			expect(answer).toBe(REFUSED);
			expect(held.log).toEqual([REFUSED]);
		} finally {
			await api.shutdown();
		}
	});
});
