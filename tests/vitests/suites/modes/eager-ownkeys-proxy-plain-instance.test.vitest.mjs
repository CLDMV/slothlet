/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/modes/eager-ownkeys-proxy-plain-instance.test.vitest.mjs
 *	@Date: 2026-12-20T20:32:01-08:00 (1797827521)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T20:53:24-08:00 (1797828804)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A plain class instance under a mounted member is pruned by a remove whatever the permissions and mode.
 *
 * @description
 * A module's exported member can hold a plain class instance with no members, no Proxy behind it. With permissions on
 * the instance is handed out as a stand-in; that stand-in fronts none of a module's code, so the remove
 * walk prunes it like the plain instance it is, as it does with permissions off:
 *
 *   add("ns", { exports: { inner: new Plain() } }, { id: "mem" })
 *   add("ns.inner.sub", { exports: { ok } }, { id: "m1" })
 *   remove("m1")        →  "inner" in (api.ns ?? {}) === false
 *
 * @module tests/vitests/suites/modes/eager-ownkeys-proxy-plain-instance
 */
import { describe, it, expect, afterEach, afterAll } from "vitest";
import fs from "node:fs";
import path from "node:path";
import slothlet from "@cldmv/slothlet";
import { makeTestTmpDirSync } from "../../setup/test-fixtures-tmp.mjs";

/** One configuration per mode, runtime and permissions setting. */
const CONFIGS = [];
for (const mode of ["eager", "lazy"]) {
	for (const runtime of ["async", "live"]) {
		for (const permissions of ["off", "on"]) {
			CONFIGS.push({ mode, runtime, permissions });
		}
	}
}

/** The fixture base folder: a fresh folder of this run, removed in afterAll. */
const BASE = makeTestTmpDirSync("eager-ownkeys-proxy-plain-instance");
fs.mkdirSync(path.join(BASE, "factory"), { recursive: true });
fs.writeFileSync(
	path.join(BASE, "factory", "factory.mjs"),
	["class Plain {}", "export function make() {", "	return new Plain();", "}", "export default { make };"].join("\n")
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
 * @param {{mode: string, runtime: string, permissions: string}} config - The configuration.
 * @returns {object} The options.
 */
const options = (config) => ({
	base: BASE,
	mode: config.mode,
	runtime: config.runtime,
	silent: true,
	...(config.permissions === "on" ? { permissions: { mode: "on" } } : {})
});

class Plain {}

describe("A plain class instance under a mounted member", () => {
	it.each(CONFIGS)("$mode / $runtime / permissions $permissions: an instance handed in is pruned by the remove", async (config) => {
		api = await slothlet(options(config));
		await api.slothlet.api.add("ns", { exports: { inner: new Plain() } }, { id: "mem" });
		await api.slothlet.api.add("ns.inner.sub", { exports: { ok: () => "ok" } }, { id: "m1" });
		await api.slothlet.api.remove("m1");
		const ns = await api.ns;
		expect("inner" in (ns ?? {})).toBe(false);
	});

	it.each(CONFIGS)(
		"$mode / $runtime / permissions $permissions: an instance a module's function returns is pruned by the remove",
		async (config) => {
			api = await slothlet(options(config));
			const instance = await api.factory.make();
			await api.slothlet.api.add("ns", { exports: { inner: instance } }, { id: "mem" });
			await api.slothlet.api.add("ns.inner.sub", { exports: { ok: () => "ok" } }, { id: "m1" });
			await api.slothlet.api.remove("m1");
			const ns = await api.ns;
			expect("inner" in (ns ?? {})).toBe(false);
		}
	);
});
