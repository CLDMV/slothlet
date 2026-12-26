/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/modes/eager-ownkeys-proxy-standin.test.vitest.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T20:53:25-08:00 (1797828805)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A class instance a module returns is held and pruned without running the module's code, whether its constructor fronts a Proxy or nothing.
 *
 * @description
 * A module can return a class instance whose constructor hands back a Proxy of its own: the
 * runtime wraps the instance for context propagation, and the wrapper's traps run what the
 * instance behind runs, which is the module's code. Listing such a wrapped instance — from the
 * remove walk through holdsApiMembers, or from the constructor's debug key listing — ran the
 * module's ownKeys trap. The module-code check must hold the node and skip the listing for a
 * wrapped instance whose instance behind is a module's Proxy, and it must not take a wrapped
 * instance with nothing of a module's behind it for module code, so a remove prunes it like a
 * plain instance.
 *
 * @module tests/vitests/suites/modes/eager-ownkeys-proxy-standin
 */
import { describe, it, expect, afterEach, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

/** One configuration per mode and runtime of the shared matrix. */
const CONFIGS = [];
for (const entry of getMatrixConfigs()) {
	const { mode, runtime } = entry.config;
	if (!CONFIGS.some((c) => c.mode === mode && c.runtime === runtime)) CONFIGS.push({ mode, runtime });
}

/** The fixture base folder: a fresh folder of this run, removed in afterAll. */
const BASE = makeTestTmpDirSync("eager-ownkeys-proxy-standin");
fs.mkdirSync(path.join(BASE, "factory"), { recursive: true });
fs.writeFileSync(
	path.join(BASE, "factory", "factory.mjs"),
	[
		"const state = { ownKeys: 0 };",
		"class Empty {}",
		"class Box {",
		"	constructor() {",
		"		this.a = 1;",
		"		return new Proxy(this, {",
		"			ownKeys(t) {",
		"				state.ownKeys += 1;",
		"				return Reflect.ownKeys(t);",
		"			}",
		"		});",
		"	}",
		"}",
		"export function make() {",
		"	return new Box();",
		"}",
		"export function makeEmpty() {",
		"	return new Empty();",
		"}",
		"export default { make, makeEmpty, state };"
	].join("\n")
);
/** The last api this file loaded, for the afterEach shutdown. */
let api;

afterEach(async () => {
	if (api) {
		await api.slothlet.shutdown();
		api = null;
	}
});

afterAll(() => {
	fs.rmSync(BASE, { recursive: true, force: true });
});

/**
 * The slothlet options for a configuration.
 * @param {{mode: string, runtime: string}} config - The configuration.
 * @returns {object} The options.
 */
const options = (config) => ({ base: BASE, mode: config.mode, runtime: config.runtime, silent: true });

describe("A wrapped class instance fronting its constructor's Proxy", () => {
	it.each(CONFIGS)("$mode / $runtime: the remove walk holds the node without listing it", async (config) => {
		api = await slothlet(options(config));
		const w = await api.factory.make();
		await api.slothlet.api.add("ns", { exports: { inner: w } }, { id: "mem" });
		await api.slothlet.api.add("ns.inner.sub", { exports: { ok: () => "ok" } }, { id: "m1" });
		await api.slothlet.api.remove("m1");
		const ns = await api.ns;
		expect(ns.inner).toBeDefined();
		expect(ns.inner.sub).toBeUndefined();
		const factory = await api.factory;
		expect(factory.state.ownKeys).toBe(0);
	});

	it.each(CONFIGS)("$mode / $runtime: the constructor's debug key listing does not list it", async (config) => {
		api = await slothlet({ ...options(config), debug: { wrapper: true } });
		await api.slothlet.api.add("config.s", { exports: { inner: await api.factory.make() } }, { id: "c1" });
		const factory = await api.factory;
		expect(factory.state.ownKeys).toBe(0);
	});
});

describe("A wrapped class instance with nothing of a module's behind it", () => {
	it.each(CONFIGS)("$mode / $runtime: the remove walk prunes it like a plain instance", async (config) => {
		api = await slothlet(options(config));
		const w = await api.factory.makeEmpty();
		await api.slothlet.api.add("ns", { exports: { inner: w } }, { id: "mem" });
		await api.slothlet.api.add("ns.inner.sub", { exports: { ok: () => "ok" } }, { id: "m1" });
		await api.slothlet.api.remove("m1");
		const ns = await api.ns;
		expect(ns?.inner).toBeUndefined();
	});
});
