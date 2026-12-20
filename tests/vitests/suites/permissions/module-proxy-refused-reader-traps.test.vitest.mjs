/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/module-proxy-refused-reader-traps.test.vitest.mjs
 *	@Date: 2026-12-19T17:47:07-08:00 (1797731227)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T18:23:31-08:00 (1797733411)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's own Proxy runs none of its traps for a reader that may not call its node.
 *
 * @description
 * The node is the self-named `rpx/rpx.mjs`, whose default is a Proxy every trap of which notes itself in a shared record
 * (`lib/log.mjs`) before it answers as its target does, with a named export beside it. The `user` module awaits the node
 * (`await self.rpx`, which looks `then` up on it) and then reads `box`, asks `"box" in`, describes `box` or lists the
 * keys. Under rules that refuse `user` the call of `rpx` (the node and everything below it, or only its calls), the
 * route is refused and the record holds nothing for it: the reader is checked before the Proxy is asked anything, the
 * `then` lookup of the await included, which answers as a Proxy holding no `then` does.
 *
 * The one place the Proxy runs is a lazy node's first load, which the reader's await starts: the load reads the
 * Proxy as its definer under no caller, apart from the read that asked for it (docs/PERMISSIONS.md). Those rows hold the
 * record up to the await to what the same load records when it runs in the background (`loader.materialize`) with no
 * reader at all, and the record after the await to nothing. Eager and lazy; async and live; before and after the first load.
 * @module tests/vitests/suites/permissions/module-proxy-refused-reader-traps
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { calls, reset } from "../../../../api_tests/api_test_module_proxy_traps/lib/log.mjs";

const BASE = resolve("api_tests/api_test_module_proxy_traps/api");

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

const deny = (target) => ({ caller: "user.**", target, effect: "deny" });

/**
 * The rules that refuse `user` the call of the node.
 * @type {Record<string, Array<object>>}
 */
const RULES = {
	"the node and below": [deny("rpx"), deny("rpx.**")],
	"the node's calls": [deny("rpx:call"), deny("rpx.**:call")]
};

const ROUTES = ["await", "read", "has", "descriptor", "keys"];

/** What the record holds where the await settled. @type {string} */
const AWAITED = "awaited";

const instances = [];

afterEach(async () => {
	while (instances.length)
		await instances
			.pop()
			.shutdown()
			.catch(() => {});
});

/**
 * Build the api under the rules.
 * @param {{mode: string, runtime: string}} config - The mode and runtime.
 * @param {Array<object>} rules - The rules.
 * @param {object} [extra] - More options.
 * @returns {Promise<object>} The api.
 */
async function boot({ mode, runtime }, rules, extra = {}) {
	const api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules }, ...extra });
	instances.push(api);
	return api;
}

/**
 * What a lazy node's first load records with no reader: the load the background materialization runs.
 * @param {{mode: string, runtime: string}} config - The mode and runtime.
 * @param {Array<object>} rules - The rules.
 * @returns {Promise<Array<string>>} The record.
 */
async function loadAlone(config, rules) {
	reset();
	const api = await boot(config, rules, { loader: { materialize: true } });
	await api.slothlet.materialize.wait();
	return [...calls];
}

describe("the record holds the traps the Proxy runs", () => {
	it("for a reader that may call the node", async () => {
		const api = await boot({ mode: "eager", runtime: "async" }, [deny("nothing.here")]);
		await api.user;
		reset();
		expect(await api.user.touch("read")).toBe("answered");
		expect(calls.slice(calls.indexOf(AWAITED) + 1).some((entry) => entry.endsWith(":box"))).toBe(true);
	});
});

describe.each(CONFIGS)("a reader refused the call of a node holding a module's own Proxy ($mode, $runtime)", (config) => {
	const cases = Object.keys(RULES).flatMap((rules) =>
		["before the first load", "after the first load"].flatMap((load) => ROUTES.map((route) => [rules, load, route]))
	);

	it.each(cases)("rules on %s, %s, by %s: refused, and the Proxy runs no trap for it", async (rules, load, route) => {
		const loading = config.mode === "lazy" && load === "before the first load";
		const alone = loading ? await loadAlone(config, RULES[rules]) : [];
		const api = await boot(config, RULES[rules]);
		await api.user;
		if (load === "after the first load") await api.rpx;
		reset();
		expect(await api.user.touch(route)).toBe(route === "await" ? "answered" : "PERMISSION_DENIED");
		const mark = calls.indexOf(AWAITED);
		expect(mark).toBeGreaterThanOrEqual(0);
		expect(calls.slice(mark + 1)).toEqual([]);
		expect(calls.slice(0, mark)).toEqual(alone);
	});
});
