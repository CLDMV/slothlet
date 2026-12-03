/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/rules-survive-reload.test.vitest.mjs
 *	@Date: 2026-12-02T00:00:00-07:00 (1796194800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-02T21:41:59-08:00 (1796276519)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A `permissions.rules` config refusal holds across `shutdown()` then `reload()` and
 * across `restart()`.
 *
 * @description
 * LIFECYCLE.md documents a `reload()` of an instance that has shut down as bringing it back, with
 * every config-declared value in force again. The permission rules declared in the config are
 * config-declared values: after `shutdown()` then `reload()` the instance must come back with them,
 * exactly as a fresh instance built from the same config has them. The same holds for `restart()`.
 *
 * Fixture: `api_tests/api_test_permission_rules_reload`. A config rule refuses the `guest` module's
 * calls into `keeper`; `open` stays reachable. Runtime-added rules follow what reload documents for
 * runtime permission state: they are recorded for reload replay, so they come back too.
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

const BASE = path.join(path.dirname(TEST_DIRS.API_TEST), "api_test_permission_rules_reload");

const CONFIG_RULES = [{ caller: "guest.**", target: "keeper.**", effect: "deny" }];

describe.each(getMatrixConfigs({}))("Permissions > config rules survive shutdown then reload > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown().catch(() => {});
		api = null;
	});

	/**
	 * Boot the fixture api for the current matrix config.
	 * @param {object} [overrides] - Extra config.
	 * @returns {Promise<object>} The api.
	 */
	async function create(overrides = {}) {
		api = await slothlet({ ...config, base: BASE, silent: true, ...overrides });
		return api;
	}

	/**
	 * Shut the instance down and reload it, per the documented reload-after-shutdown flow.
	 * @returns {Promise<void>}
	 */
	async function shutdownThenReload() {
		await api.shutdown();
		await api.slothlet.reload();
	}

	it("keeps the allowed call working across shutdown then reload", async () => {
		await create({ permissions: { policy: "allow", rules: CONFIG_RULES } });
		expect(await api.guest.askOpen()).toEqual({ ok: true, value: "open" });
		await shutdownThenReload();
		expect(await api.guest.askOpen()).toEqual({ ok: true, value: "open" });
		expect(await api.keeper.read()).toBe("kept");
	});

	it("refuses the guest's call into keeper again after shutdown then reload, with the same code", async () => {
		await create({ permissions: { policy: "allow", rules: CONFIG_RULES } });
		expect(await api.guest.ask()).toEqual({ ok: false, code: "PERMISSION_DENIED" });
		await shutdownThenReload();
		expect(await api.guest.ask()).toEqual({ ok: false, code: "PERMISSION_DENIED" });
		expect(await api.keeper.read()).toBe("kept");
		expect(api.slothlet.permissions.control.report().mode).toBe("on");
	});

	it("comes back from restart with the config's refusal and the allowed call", async () => {
		await create({ permissions: { policy: "allow", rules: CONFIG_RULES } });
		expect(await api.guest.ask()).toEqual({ ok: false, code: "PERMISSION_DENIED" });
		await api.slothlet.restart();
		expect(await api.guest.ask()).toEqual({ ok: false, code: "PERMISSION_DENIED" });
		expect(await api.guest.askOpen()).toEqual({ ok: true, value: "open" });
		expect(await api.keeper.read()).toBe("kept");
	});

	it("brings a runtime-added rule back across shutdown then reload, as reload's replay keeps it", async () => {
		await create({ permissions: { policy: "allow", rules: CONFIG_RULES } });
		api.slothlet.permissions.rules.add({ caller: "guest.**", target: "open.**", effect: "deny" });
		expect(await api.guest.askOpen()).toEqual({ ok: false, code: "PERMISSION_DENIED" });
		await shutdownThenReload();
		expect(await api.guest.askOpen()).toEqual({ ok: false, code: "PERMISSION_DENIED" });
		expect(await api.guest.ask()).toEqual({ ok: false, code: "PERMISSION_DENIED" });
		expect(await api.keeper.read()).toBe("kept");
	});
});
