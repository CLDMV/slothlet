/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/browser/live-load-context.browser.test.vitest.mjs
 *	@Date: 2026-12-12T09:59:35-08:00 (1797098375)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-14T14:53:24+00:00 (1797260004)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Code that runs while a lazy folder is loading keeps its module and its run's context, in a real
 * browser (#1393).
 *
 * @description
 * Fixture `api_test_live_load_context_browser`. `near` is loaded first; `y` is a folder of two files whose load takes
 * about 120 ms. Module `x` is permitted `near`, `y` and `z` under policy `deny`, or denied `near` under policy `allow`
 * (the denied rows). Each row runs once with `x`'s own read starting the load and once with the host's read just before
 * the call. The expected answers are the ones the same call gives with no load in flight: a permitted module is let
 * through and a denied one refused, `metadata.self()` names the leaf, and `context` holds the run's values.
 *
 * @module tests/browser/live-load-context.browser
 */

import { describe, it, expect } from "vitest";
import { env } from "./helpers/browser-env.mjs";

const FIXTURE = "api_tests/api_test_live_load_context_browser";
const FILES = ["near/plain.mjs", "near/more.mjs", "y/item.mjs", "y/more.mjs", "x/x.mjs", "z/z.mjs"];

const ALLOWED = ["near", "near.**", "y", "y.**", "z", "z.**"];
const SETS = {
	permitted: { policy: "deny", rules: ALLOWED.map((target) => ({ caller: "x.**", target, effect: "allow" })) },
	denied: {
		policy: "allow",
		rules: ["near", "near.**"].map((target) => ({ caller: "x.**", target, effect: "deny" }))
	}
};
const CALLED = 'RESULT by ["x","go"]';

/**
 * Compose the fixture, lazy and live, and use `near` and `x` once so neither is loading.
 * @param {string|null} set - A key of SETS, or null for no permission system.
 * @returns {Promise<object>} The api.
 */
async function boot(set) {
	const api = await env.compose({
		fixture: FIXTURE,
		root: "api",
		files: FILES,
		options: { mode: "lazy", runtime: "live", ...(set ? { permissions: SETS[set] } : {}) }
	});
	await api.near.plain.call();
	await api.x.go("none", "none", "get");
	await api.z.read();
	return api;
}

const FLOWS = {
	plain: (api, fn) => fn(),
	run: (api, fn) => api.slothlet.context.run({ k: 1 }, fn),
	scope: (api, fn) => api.slothlet.context.scope({ context: { k: 1 }, fn })
};

/**
 * Run one row: the load is started by `x`'s own read ("own"), by the host's read just before the call ("host"), or by
 * nobody ("none"); the host awaits the body directly, and the answer is returned once the load is over.
 * @param {string|null} set - The permission set.
 * @param {string} flow - A key of FLOWS.
 * @param {string} starter - "own", "host" or "none".
 * @param {function(object, string): *} body - The call, given the api and what `x` is told to start.
 * @returns {Promise<*>} The answer.
 */
async function row(set, flow, starter, body) {
	const api = await boot(set);
	try {
		let result;
		try {
			result = await FLOWS[flow](api, async () => {
				// The host's read is made inside the flow the call runs in, just before the call.
				if (starter === "host") void api.y.item.v;
				return await body(api, starter === "own" ? "own" : "none");
			});
		} catch (error) {
			result = `!!${error?.code ?? error?.name}`;
		}
		if (starter !== "none") await api.y.item.v;
		return result;
	} finally {
		await api.shutdown();
	}
}

describe("browser: code that runs while a lazy folder loads (#1393)", () => {
	describe.each(["own", "host"])("a permitted module, the load is started by the %s read", (starter) => {
		const ROWS = [
			["a call of `near` right after the read", "plain", (a, how) => a.x.go(how, "none", "call"), CALLED],
			["a call of `near` after an await", "plain", (a, how) => a.x.go(how, "tick", "call"), CALLED],
			["a call of `near` after two awaits", "plain", (a, how) => a.x.go(how, "ticks", "call"), CALLED],
			["a call of `near` after a timer", "plain", (a, how) => a.x.go(how, "timer", "call"), CALLED],
			["a read of `near`", "plain", (a, how) => a.x.go(how, "tick", "get"), "TOKEN"],
			["a write to `near`", "plain", (a, how) => a.x.go(how, "tick", "set"), "wrote"],
			["a member added to `near`", "plain", (a, how) => a.x.go(how, "tick", "put"), "put"],
			["a member deleted from `near`", "plain", (a, how) => a.x.go(how, "tick", "del"), "deleted"],
			["a call of `near` in run()", "run", (a, how) => a.x.go(how, "tick", "call"), CALLED],
			["a call of `near` in scope()", "scope", (a, how) => a.x.go(how, "tick", "call"), CALLED],
			["a write to its own state", "plain", (a, how) => a.x.own(how), "wrote own"],
			["its own identity", "plain", (a, how) => a.x.who(how), "x.who"]
		];
		it.each(ROWS)("%s", async (title, flow, body, expected) => {
			expect(await row("permitted", flow, starter, body)).toBe(expected);
		});

		it("a call of `near` once the load is over", async () => {
			const out = await row("permitted", "plain", starter, async (a, how) => {
				if (how === "own") await a.x.go("own", "none", "get");
				if (starter !== "none") await a.y.item.v;
				return a.x.go("none", "none", "call");
			});
			expect(out).toBe(CALLED);
		});
	});

	describe.each(["own", "host"])("the run's context, the load is started by the %s read", (starter) => {
		it("run(): `context.k` right after the read", async () => {
			expect(await row(null, "run", starter, (a, how) => a.x.ctx(how, "none"))).toBe(1);
		});
		it("scope(): `context.k` right after the read", async () => {
			expect(await row(null, "scope", starter, (a, how) => a.x.ctx(how, "none"))).toBe(1);
		});
		it("run(): `context.k` after an await", async () => {
			expect(await row(null, "run", starter, (a, how) => a.x.ctx(how, "tick"))).toBe(1);
		});
		it("run(): `context.k` read by another module called in the same run", async () => {
			expect(await row(null, "run", starter, (a, how) => (how === "own" ? a.x.other() : a.z.read()))).toBe(1);
		});
	});

	describe.each(["own", "host"])("a denied module, the load is started by the %s read", (starter) => {
		const OPS = ["call", "get", "set", "put", "del"];
		it.each(OPS)("a %s on `near` is answered as with no load in flight", async (op) => {
			const reference = await row("denied", "plain", "none", (a) => a.x.go("none", "tick", op));
			expect(reference).toMatch(/^!/);
			expect(await row("denied", "plain", starter, (a, how) => a.x.go(how, "tick", op))).toBe(reference);
		});
	});

	describe.each(["reload", "restart"])("%s() while a load is in flight", (kind) => {
		it.each(["own", "host"])(
			`a permitted module and the run's context are right after it, the load started by the %s read`,
			async (starter) => {
				const api = await boot("permitted");
				try {
					if (starter === "own") await api.x.go("own", "none", "get");
					else void api.y.item.v;
					await api.slothlet[kind]();
					expect(await api.x.go("none", "tick", "call")).toBe(CALLED);
					expect(await api.slothlet.context.run({ k: 1 }, () => api.x.ctx("none", "tick"))).toBe(1);
					if (starter !== "none") await api.y.item.v;
					expect(await api.x.go("none", "tick", "call")).toBe(CALLED);
					expect(await api.slothlet.context.run({ k: 1 }, () => api.x.ctx("none", "tick"))).toBe(1);
					expect(await api.near.plain.call()).toBe("RESULT by null");
				} finally {
					await api.shutdown();
				}
			}
		);
	});

	describe("what stays as it is", () => {
		it("a permitted module with no load in flight, after two awaits", async () => {
			expect(await row("permitted", "plain", "none", (a) => a.x.go("none", "ticks", "call"))).toBe(CALLED);
		});

		it("the run's context with no load in flight, after two awaits", async () => {
			expect(await row(null, "run", "none", (a) => a.x.ctx("none", "ticks"))).toBe(1);
		});

		it("the host's own call while the load is in flight runs as the host", async () => {
			const out = await row("permitted", "plain", "host", async (a) => {
				await 0;
				return a.near.plain.call();
			});
			expect(out).toBe("RESULT by null");
		});

		it("the host's own call while a load `x` started is in flight runs as the host", async () => {
			const out = await row("permitted", "plain", "own", async (a) => {
				await a.x.go("own", "none", "get");
				await 0;
				return a.near.plain.call();
			});
			expect(out).toBe("RESULT by null");
		});
	});
});
