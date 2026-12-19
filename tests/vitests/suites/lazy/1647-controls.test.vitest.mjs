/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/1647-controls.test.vitest.mjs
 *	@Date: 2026-12-18T20:00:42-08:00 (1797652842)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T20:00:42-08:00 (1797652842)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_1647_subfolder_module_await/api");
const instances = [];
afterEach(async () => {
	while (instances.length) {
		const api = instances.pop();
		await Promise.race([api.shutdown().catch(() => {}), new Promise((r) => setTimeout(r, 2000))]);
	}
});

// #1647 settle controls: each of these settled while the module-code subfolder await hung.
it("control: host code inside the scope reads the unloaded subfolder through the run's view", async () => {
	const api = await slothlet({ base: BASE, mode: "lazy", runtime: "async", silent: true, permissions: { mode: "on", policy: "allow" } });
	instances.push(api);
	await api.slothlet.context.scope({
		context: {},
		isolation: "full",
		self: true,
		fn: async (view) => {
			const d = await view.o.deep;
			expect(d.gamma).toBe(7);
		}
	});
});

it("control: permissions off, the same module leaf settles", async () => {
	const api = await slothlet({ base: BASE, mode: "lazy", runtime: "async", silent: true });
	instances.push(api);
	const got = await api.slothlet.context.scope({
		context: {},
		isolation: "full",
		self: true,
		fn: async () => {
			return await api.user.heir("deep", 1);
		}
	});
	expect(got[3]).toEqual({ gamma: 7 });
});

it("control: o.deep preloaded before the scope, the module leaf settles", async () => {
	const api = await slothlet({ base: BASE, mode: "lazy", runtime: "async", silent: true, permissions: { mode: "on", policy: "allow" } });
	instances.push(api);
	await api.o.deep;
	const got = await api.slothlet.context.scope({
		context: {},
		isolation: "full",
		self: true,
		fn: async () => {
			return await api.user.heir("deep", 1);
		}
	});
	expect(got).toEqual(["taken", true, 1, { gamma: 7 }]);
});

it("control: the same call outside any scope settles and defines the envelope", async () => {
	const api = await slothlet({ base: BASE, mode: "lazy", runtime: "async", silent: true, permissions: { mode: "on", policy: "allow" } });
	instances.push(api);
	const got = await api.user.heir("deep", 1);
	expect(got).toEqual(["taken", true, 1, { gamma: 7 }]);
});

it("control: a module leaf awaits an unloaded top-level lazy folder inside the scope", async () => {
	const api = await slothlet({ base: BASE, mode: "lazy", runtime: "async", silent: true, permissions: { mode: "on", policy: "allow" } });
	instances.push(api);
	const got = await api.slothlet.context.scope({
		context: {},
		isolation: "full",
		self: true,
		fn: async () => {
			return await api.probe.topFolder();
		}
	});
	expect(got).toEqual(["leaf"]);
});
