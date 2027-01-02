/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-handed-api-stored-instance-2541.test.vitest.mjs
 *	@Date: 2026-12-31T23:33:40-08:00 (1798788820)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-31T23:48:02-08:00 (1798789682)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #2541 — a class instance a module puts on the api the host passed it runs as the host. A module that
 * assigns a class instance to the api root through `self` owns it: called later by the host, its method runs as that
 * module and a write of it outside the module's mount is refused `LOOSE_SET_NOT_OWNED`. The same instance placed by an
 * assignment or a definition through the `api` argument the host handed the module has run as the host instead, so the
 * write lands. Holds in eager and lazy mode, in both runtimes.
 *
 * @description
 * Fixture `api_test_2541_handed_instance` (with the added modules `api_test_2541_handed_instance_guest` and
 * `api_test_2541_handed_instance_victim`). The module "guest" places one instance three ways while the permission
 * system is off (the instance is created with no `permissions` config); the host switches it on with `control.mode("on")`
 * and calls the method through each placement. The method writes into `victim.v.flag`, outside the module's mount.
 *
 * @module tests/vitests/suites/permissions/permissions-handed-api-stored-instance-2541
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

describe.each(MATRIX)("Permissions > a class instance a module puts on the handed api > $name (#2541)", ({ mode, runtime }) => {
	let api;

	beforeAll(async () => {
		api = await slothlet({ base: path.join(ROOT, "api_test_2541_handed_instance/api"), mode, runtime, silent: true });
		await api.slothlet.api.add("victim", path.join(ROOT, "api_test_2541_handed_instance_victim/api"), { id: "victim" });
		await api.slothlet.api.add("guest", path.join(ROOT, "api_test_2541_handed_instance_guest/api"), { id: "guest" });
		// The module places the instance three ways while the system is off.
		await api.guest.x.viaSelf();
		await api.guest.x.viaApi(api);
		await api.guest.x.viaDefine(api);
		// The host switches the system on before calling any placement.
		await api.slothlet.permissions.control.mode("on");
	});

	afterAll(async () => {
		if (api?.slothlet?.shutdown) await api.slothlet.shutdown();
		api = null;
	});

	it.each([
		["through self", "one"],
		["through the handed api", "two"],
		["by a definition through the handed api", "three"]
	])("the instance placed %s runs as the module", async (name, key) => {
		api.victim.v.flag = "clean";
		expect(await settle(() => api[key].hit())).toBe(NOT_OWNED);
		expect(api.victim.v.flag).toBe("clean");
	});
});
