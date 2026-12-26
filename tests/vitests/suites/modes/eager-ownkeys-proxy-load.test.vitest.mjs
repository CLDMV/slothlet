/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/modes/eager-ownkeys-proxy-load.test.vitest.mjs
 *	@Date: 2026-12-18T08:00:00-08:00 (1797609600)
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
 * @fileoverview A file whose export holds a Proxy with a throwing ownKeys trap loads in both modes; the trap's error surfaces only when something lists the member's keys.
 *
 * @description
 * Plain JS imports such a file without listing the Proxy's keys. The eager composition walk listed
 * them anyway, so the load failed with the trap's own error, and in lazy mode the same listing ran
 * the trap when the module's node materialized. Both modes must compose alike here: the load
 * succeeds in both, reading the member's value works in both, and listing the member's keys throws
 * the trap's error in both.
 *
 * @module tests/vitests/suites/modes/eager-ownkeys-proxy-load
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
const BASE = makeTestTmpDirSync("eager-ownkeys-proxy-load");
fs.mkdirSync(path.join(BASE, "data"), { recursive: true });
fs.writeFileSync(
	path.join(BASE, "data", "data.mjs"),
	["const inner = new Proxy({ a: 1 }, {", "	ownKeys() {", '		throw new Error("no keys");', "	}", "});", "export default { inner };"].join("\n")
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

/**
 * What a call did: its value, or the message of the error it threw.
 * @param {function(): Promise<*>} fn - The call.
 * @returns {Promise<{value?: *, threw?: string}>} The outcome.
 */
async function outcome(fn) {
	try {
		return { value: await fn() };
	} catch (error) {
		return { threw: error?.message ?? String(error) };
	}
}

describe("Eager load with a throwing ownKeys proxy in the export", () => {
	it.each(CONFIGS)("$mode / $runtime: the load succeeds", async (config) => {
		const result = await outcome(() => slothlet(options(config)));
		expect(result).toEqual({ value: expect.anything() });
		api = result.value;
	});

	it.each(CONFIGS)("$mode / $runtime: reading the member's value works", async (config) => {
		api = await slothlet(options(config));
		const data = await api.data;
		expect(data.inner.a).toBe(1);
	});

	it.each(CONFIGS)("$mode / $runtime: listing the member's keys surfaces the trap's error", async (config) => {
		api = await slothlet(options(config));
		// Materialization succeeds first: the trap's error belongs to the listing, not to the load.
		const data = await api.data;
		const listing = await outcome(async () => Object.keys(data.inner));
		expect(listing).toEqual({ threw: "no keys" });
	});

	it.each(CONFIGS)("$mode / $runtime: listing the export's own keys does not reach the proxy", async (config) => {
		api = await slothlet(options(config));
		const listing = await outcome(async () => Object.keys(await api.data));
		expect(listing).toEqual({ value: ["inner"] });
	});
});
