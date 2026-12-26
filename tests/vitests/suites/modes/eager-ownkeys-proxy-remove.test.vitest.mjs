/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/modes/eager-ownkeys-proxy-remove.test.vitest.mjs
 *	@Date: 2026-12-18T19:24:48-08:00 (1797650688)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T19:28:27-08:00 (1797650907)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Removing a module mounted under an export holding a module's own Proxy settles without running the Proxy's ownKeys trap.
 *
 * @description
 * Removing a module prunes the namespaces above it, and the prune walk asks each one whether it
 * still holds a member by listing it. For a node fronting a module's own Proxy, that listing is
 * the Proxy's traps' to answer: the walk ran the module's ownKeys trap and the removal rejected
 * with the trap's error after the member had already been removed. The walk must decide such a
 * node holds its members without listing it, so the removal settles, the member is gone, and the
 * trap never runs — by id and by path, and for a module added in memory, in both modes and
 * runtimes.
 *
 * @module tests/vitests/suites/modes/eager-ownkeys-proxy-remove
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
const BASE = makeTestTmpDirSync("eager-ownkeys-proxy-remove");
fs.mkdirSync(path.join(BASE, "data"), { recursive: true });
fs.mkdirSync(path.join(BASE, "sub"), { recursive: true });
fs.writeFileSync(
	path.join(BASE, "data", "data.mjs"),
	[
		"const state = { ownKeys: 0 };",
		"const inner = new Proxy({ a: 1 }, {",
		"	ownKeys() {",
		"		state.ownKeys += 1;",
		'		throw new Error("no keys");',
		"	}",
		"});",
		"export default { inner, state };"
	].join("\n")
);
fs.writeFileSync(path.join(BASE, "sub", "sub.mjs"), 'export default { ok: () => "ok" };');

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

describe("Removing a module mounted under a proxy-holding export", () => {
	it.each(CONFIGS)("$mode / $runtime: remove by id settles and the trap never runs", async (config) => {
		api = await slothlet(options(config));
		await api.slothlet.api.add("data.inner.sub", path.join(BASE, "sub"), { id: "s1" });
		expect(api.data.inner.sub).toBeDefined();
		await api.slothlet.api.remove("s1");
		const data = await api.data;
		expect(data.inner.sub).toBeUndefined();
		expect(data.state.ownKeys).toBe(0);
	});

	it.each(CONFIGS)("$mode / $runtime: remove by path settles and the trap never runs", async (config) => {
		api = await slothlet(options(config));
		await api.slothlet.api.add("data.inner.sub", path.join(BASE, "sub"), { id: "s1" });
		expect(api.data.inner.sub).toBeDefined();
		await api.slothlet.api.remove("data.inner.sub");
		const data = await api.data;
		expect(data.inner.sub).toBeUndefined();
		expect(data.state.ownKeys).toBe(0);
	});

	it.each(CONFIGS)("$mode / $runtime: removing a module added in memory over the proxy settles and the trap never runs", async (config) => {
		api = await slothlet(options(config));
		const state = { ownKeys: 0 };
		const ns = new Proxy(
			{ a: 1 },
			{
				ownKeys() {
					state.ownKeys += 1;
					throw new Error("no keys");
				}
			}
		);
		await api.slothlet.api.add("data", { exports: { ns } }, { id: "mem" });
		await api.slothlet.api.add("data.ns.sub", { exports: { ok: () => "ok" } }, { id: "m1" });
		await api.slothlet.api.remove("m1");
		const data = await api.data;
		expect(data.ns.sub).toBeUndefined();
		expect(state.ownKeys).toBe(0);
	});
});
