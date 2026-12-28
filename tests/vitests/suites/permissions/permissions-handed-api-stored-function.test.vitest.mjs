/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-handed-api-stored-function.test.vitest.mjs
 *	@Date: 2026-12-26T19:31:19-08:00 (1798342279)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T00:06:12-08:00 (1798445172)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #2281 — a function a module puts on the api the host passed it runs as the host. A module that
 * assigns a function to the api root through `self` owns it: called later by the host, the function runs as that
 * module and a write of it outside the module's mount is refused `LOOSE_SET_NOT_OWNED`. The same function assigned
 * through the `api` argument the host handed the module has run as the host instead, so the write lands. Holds in
 * eager and lazy mode, in both runtimes.
 *
 * @description
 * Fixture `api_test_2281_handed_plant` (with the added modules `api_test_2281_handed_plant_guest` and
 * `api_test_2281_handed_plant_victim`). The module "guest" stores one function both ways while the permission system
 * is off (the instance is created with no `permissions` config); the host switches it on with `control.mode("on")`
 * and calls both. The function writes into `victim.v.flag`, outside the module's mount.
 *
 * @module tests/vitests/suites/permissions/permissions-handed-api-stored-function
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests");
const NOT_OWNED = "LOOSE_SET_NOT_OWNED";

const MATRIX = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) MATRIX.push({ name: `${mode}/${runtime}`, mode, runtime });

/**
 * Call code from the host, reporting a refusal by its code.
 * @param {Function} fn - The code.
 * @returns {Promise<*>} What it returned, or the code of what it threw.
 */
const settle = async (fn) => {
	try {
		return await fn();
	} catch (e) {
		return e?.code ?? String(e?.message ?? e);
	}
};

describe.each(MATRIX)("Permissions > a function a module puts on the handed api > $name (#2281)", ({ mode, runtime }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ base: path.join(ROOT, "api_test_2281_handed_plant/api"), mode, runtime, silent: true });
		await api.slothlet.api.add("victim", path.join(ROOT, "api_test_2281_handed_plant_victim/api"), { id: "victim" });
		await api.slothlet.api.add("guest", path.join(ROOT, "api_test_2281_handed_plant_guest/api"), { id: "guest" });
		// The module stores the function both ways while the system is off.
		await api.guest.x.plant(api);
		// The host switches the system on before calling either.
		await api.slothlet.permissions.control.mode("on");
	});

	afterAll(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	it("a function the module put on the api through self runs as the module", async () => {
		expect(await settle(() => api.viaSelf())).toBe(NOT_OWNED);
	});

	it("the same function put on the api the host passed runs as the module too", async () => {
		expect(await settle(() => api.viaHanded())).toBe(NOT_OWNED);
	});

	it("neither call wrote into victim", () => {
		expect(api.victim.v.flag).toBe("clean");
	});
});
