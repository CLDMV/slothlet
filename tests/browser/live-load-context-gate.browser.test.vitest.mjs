/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/browser/live-load-context-gate.browser.test.vitest.mjs
 *	@Date: 2026-12-19T20:27:10+00:00 (1797712030)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T20:27:10+00:00 (1797712030)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview reload() and restart() while a load is in flight, at a gate the test holds (#1709): the load's
 * progress is arranged explicitly, so the reload lands at a fixed point in it — no timing waits decide where.
 *
 * @description
 * Fixture `api_test_live_load_context_gate`. `g/hold.mjs`'s top level reports its arrival on the page's load gate
 * (`globalThis.__liveLoadGate`) and then awaits the gate, so its load is in flight exactly as long as the test holds
 * the gate — and there is no timer at the top level, so nothing the load registers races the reload that lands while
 * it is held. `x` is permitted `near` and `g` under policy `deny`. Each row starts the load by `x`'s own read or the
 * host's read, waits until the loading file reports it is held at the gate, and then reloads (or restarts) while the
 * load is in flight. The answers are the ones the same calls give with no load in flight: a permitted module is let
 * through and the run's context holds the run's values, on the copy the reload built as well.
 *
 * @module tests/browser/live-load-context-gate
 */

import { describe, it, expect } from "vitest";
import { env } from "./helpers/browser-env.mjs";

const FIXTURE = "api_tests/api_test_live_load_context_gate";
const FILES = ["near/plain.mjs", "x/x.mjs", "g/hold.mjs"];

const PERMITTED = {
	policy: "deny",
	rules: ["near", "near.**", "g", "g.**"].map((target) => ({ caller: "x.**", target, effect: "allow" }))
};
const CALLED = 'RESULT by ["x","go"]';

/**
 * Arm the page's load gate: the loading file's top level reports its arrival on it and awaits it until the test
 * releases the gate. A load started with no gate armed runs on at once.
 * @returns {{release: function(): void, gate: {arrived: function(): Promise<void>}}} The release, and the loading
 *   file's arrival.
 */
function loadGate() {
	let release;
	const done = new Promise((resolve) => {
		release = resolve;
	});
	let wake = null;
	let arrivedFlag = false;
	const gate = {
		done,
		arrive: () => {
			arrivedFlag = true;
			wake?.();
			wake = null;
		},
		arrived: () =>
			arrivedFlag
				? Promise.resolve()
				: new Promise((resolve) => {
						wake = resolve;
					})
	};
	globalThis.__liveLoadGate = gate;
	return { release, gate };
}

/**
 * Compose the fixture, lazy and live, and use `near` and `x` once so neither is loading.
 * @param {boolean} permitted - Whether `x` runs under the permitted set.
 * @returns {Promise<object>} The api.
 */
async function boot(permitted) {
	const api = await env.compose({
		fixture: FIXTURE,
		root: "api",
		files: FILES,
		options: { mode: "lazy", runtime: "live", ...(permitted ? { permissions: PERMITTED } : {}) }
	});
	await api.near.plain.call();
	await api.x.go("none", "none", "get");
	return api;
}

describe("browser: a reload while a load is held at a gate the test controls (#1709)", () => {
	describe.each(["reload", "restart"])("%s() while a load is held at the gate", (kind) => {
		it.each(["own", "host"])(
			"a permitted module and the run's context are right after it, the load started by the %s read",
			async (starter) => {
				const api = await boot(true);
				let release;
				try {
					const held = loadGate();
					release = held.release;
					if (starter === "own") await api.x.go("own", "none", "get");
					else void api.g.hold.v;
					// The loading file reports it is held at the gate: the load is in flight, at a fixed point.
					await held.gate.arrived();
					// The reload starts while the load is in flight, and the gate opens before the reload's own
					// loads run, so the reload can finish.
					const reloaded = api.slothlet[kind]();
					release();
					await reloaded;
					expect(await api.x.go("none", "tick", "call")).toBe(CALLED);
					expect(await api.slothlet.context.run({ k: 1 }, () => api.x.ctx("none", "tick"))).toBe(1);
					await api.g.hold.v;
					expect(await api.x.go("none", "tick", "call")).toBe(CALLED);
					expect(await api.slothlet.context.run({ k: 1 }, () => api.x.ctx("none", "tick"))).toBe(1);
					expect(await api.near.plain.call()).toBe("RESULT by null");
				} finally {
					release?.();
					globalThis.__liveLoadGate = null;
					await api.shutdown();
				}
			}
		);

		it("the copy the reload builds is held at the gate on its first access, until the test opens it", async () => {
			const api = await boot(true);
			let release;
			try {
				const first = loadGate();
				release = first.release;
				void api.g.hold.v;
				await first.gate.arrived();
				const reloaded = api.slothlet[kind]();
				release();
				await reloaded;
				// The rebuild loads lazily: the reloaded copy of the file is evaluated on the first access, and
				// its top level reports it is held at the gate the same way the first copy was.
				const second = loadGate();
				release = second.release;
				const reading = api.g.hold.v;
				await second.gate.arrived();
				release();
				expect(await reading).toBe("loaded");
				expect(await api.x.go("none", "tick", "call")).toBe(CALLED);
				expect(await api.slothlet.context.run({ k: 1 }, () => api.x.ctx("none", "tick"))).toBe(1);
			} finally {
				release?.();
				globalThis.__liveLoadGate = null;
				await api.shutdown();
			}
		});
	});

	it("a load held at the gate keeps the run's context across the wait, with no reload", async () => {
		const api = await boot(true);
		let release;
		try {
			const held = loadGate();
			release = held.release;
			void api.g.hold.v;
			await held.gate.arrived();
			const answer = await api.slothlet.context.run({ k: 1 }, async () => {
				release();
				return api.x.ctx("none", "none");
			});
			expect(answer).toBe(1);
			expect(await api.g.hold.v).toBe("loaded");
		} finally {
			release?.();
			globalThis.__liveLoadGate = null;
			await api.shutdown();
		}
	});
});
