/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/rules-survive-reload.test.vitest.mjs
 *	@Date: 2026-12-02T00:00:00-07:00 (1796194800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-03T04:13:23-08:00 (1796300003)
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
 *
 * The mode the config declares comes back with the instance: an `off` or `disabled` config returns
 * with its rules registered but unenforced, exactly as a fresh instance built from it is, and a
 * runtime enable of a disabled config (`control.mode("on")`) is runtime state, not config state, so
 * the instance comes back disabled. The seal is runtime state reload documents as preserved, so it
 * comes back sealed: policy changes stay refused with `PERMISSION_SEALED`.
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

	it("refuses the guest's call into keeper again after shutdown then reload, with the same code", async () => {
		await create({ permissions: { policy: "allow", rules: CONFIG_RULES } });
		expect(await api.guest.ask()).toEqual({ ok: false, code: "PERMISSION_DENIED" });
		await shutdownThenReload();
		expect(await api.guest.ask()).toEqual({ ok: false, code: "PERMISSION_DENIED" });
		expect(await api.keeper.read()).toBe("kept");
		expect(api.slothlet.permissions.control.report().mode).toBe("on");
	});

	it("keeps the allowed call working across shutdown then reload", async () => {
		await create({ permissions: { policy: "allow", rules: CONFIG_RULES } });
		expect(await api.guest.askOpen()).toEqual({ ok: true, value: "open" });
		await shutdownThenReload();
		expect(await api.guest.askOpen()).toEqual({ ok: true, value: "open" });
		expect(await api.keeper.read()).toBe("kept");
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

	it("brings a mode-off config back across shutdown then reload with its rules registered but unenforced", async () => {
		await create({ permissions: { mode: "off", policy: "allow", rules: CONFIG_RULES } });
		expect(api.slothlet.permissions.control.report().mode).toBe("off");
		expect(await api.guest.ask()).toEqual({ ok: true, value: "kept" });
		expect(api.slothlet.permissions.global.rules.path("keeper.read")).toHaveLength(1);
		await shutdownThenReload();
		expect(api.slothlet.permissions.control.report().mode).toBe("off");
		expect(await api.guest.ask()).toEqual({ ok: true, value: "kept" });
		expect(await api.guest.askOpen()).toEqual({ ok: true, value: "open" });
		expect(await api.keeper.read()).toBe("kept");
		expect(api.slothlet.permissions.global.rules.path("keeper.read")).toHaveLength(1);
	});

	it("brings a mode-disabled config back across shutdown then reload with nothing enforced", async () => {
		await create({ permissions: { mode: "disabled", policy: "allow", rules: CONFIG_RULES } });
		expect(api.slothlet.permissions.control.report().mode).toBe("disabled");
		expect(await api.guest.ask()).toEqual({ ok: true, value: "kept" });
		await shutdownThenReload();
		expect(api.slothlet.permissions.control.report().mode).toBe("disabled");
		expect(await api.guest.ask()).toEqual({ ok: true, value: "kept" });
		expect(await api.guest.askOpen()).toEqual({ ok: true, value: "open" });
		expect(await api.keeper.read()).toBe("kept");
	});

	it("loses a runtime enable of a disabled config across shutdown then reload, coming back disabled", async () => {
		await create({ permissions: { mode: "disabled", policy: "allow", rules: CONFIG_RULES } });
		expect(api.slothlet.permissions.control.mode("on")).toBe("on");
		expect(await api.guest.ask()).toEqual({ ok: false, code: "PERMISSION_DENIED" });
		await shutdownThenReload();
		expect(api.slothlet.permissions.control.report().mode).toBe("disabled");
		expect(await api.guest.ask()).toEqual({ ok: true, value: "kept" });
		expect(await api.guest.askOpen()).toEqual({ ok: true, value: "open" });
		expect(await api.keeper.read()).toBe("kept");
	});

	it("keeps the seal across shutdown then reload and refuses policy changes after it", async () => {
		await create({ permissions: { policy: "allow", rules: CONFIG_RULES } });
		api.slothlet.permissions.control.seal();
		expect(api.slothlet.permissions.control.sealed).toBe(true);
		expect(() => api.slothlet.permissions.rules.add({ caller: "guest.**", target: "open.**", effect: "deny" })).toThrow(
			expect.objectContaining({ code: "PERMISSION_SEALED" })
		);
		await shutdownThenReload();
		expect(api.slothlet.permissions.control.sealed).toBe(true);
		expect(() => api.slothlet.permissions.rules.add({ caller: "guest.**", target: "open.**", effect: "deny" })).toThrow(
			expect.objectContaining({ code: "PERMISSION_SEALED" })
		);
		expect(await api.guest.ask()).toEqual({ ok: false, code: "PERMISSION_DENIED" });
		expect(await api.keeper.read()).toBe("kept");
	});
});
