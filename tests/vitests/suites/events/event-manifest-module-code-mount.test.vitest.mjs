/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/events/event-manifest-module-code-mount.test.vitest.mjs
 *	@Date: 2026-11-29T22:55:20-08:00 (1796021720)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-29T13:51:19-08:00 (1798581079)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A manifest's event rules when module code mounts the module.
 *
 * @description
 * Mounted by the host, a manifest's event rules register at the manifest layer (event-manifest-layer). Mounted by
 * module code (which the host lets write at the module's mount path), they are that module's rules: one that reaches
 * beyond its subtree needs the host to let it manage rules there, and with that they apply as the manifest declares them.
 * @module tests/vitests/suites/events/event-manifest-module-code-mount
 */

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import { fileURLToPath } from "node:url";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIX_EVT_MODULE = path.resolve(__dirname, "../../../../api_tests/api_test_events_module");
const FIX_MOUNTER = path.resolve(__dirname, "../../../../api_tests/api_test_events_module_mounter/api");
const DELEGATE = { caller: "mgr.**", target: "slothlet.permissions.rules.add", effect: "allow" };
// The manifest mounts the module at `plugins.evt`, outside the mounting module's subtree.
const MOUNT_AT_PLUGINS = { caller: "mgr.**", target: "plugins.**:write", effect: "allow" };

describe.each(getMatrixConfigs())("Events > manifest event rules mounted by module code > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	it("applies the manifest's event rule once the host lets the mounting module manage rules beyond its subtree", async () => {
		api = await slothlet({
			...config,
			base: TEST_DIRS.API_TEST_EVENTS,
			silent: true,
			permissions: { policy: "allow", events: { policy: "notify" }, rules: [DELEGATE, MOUNT_AT_PLUGINS] }
		});
		await api.slothlet.api.add("mgr", FIX_MOUNTER);
		expect(await api.subscriber.subscribe("manifest.data")).toBe("notify");

		expect(await api.mgr.mounter.mount("@local/evt-plugin", FIX_EVT_MODULE)).toBe("done");
		expect(await api.subscriber.subscribe("manifest.data")).toBe("allow");
		// An event outside the manifest rule still falls back to the notify default.
		expect(await api.subscriber.subscribe("other.thing")).toBe("notify");
	});

	it("refuses the whole mount when the mounting module may not manage a rule beyond its subtree", async () => {
		api = await slothlet({
			...config,
			base: TEST_DIRS.API_TEST_EVENTS,
			silent: true,
			permissions: { policy: "allow", events: { policy: "notify" }, rules: [MOUNT_AT_PLUGINS] }
		});
		await api.slothlet.api.add("mgr", FIX_MOUNTER);
		expect(await api.mgr.mounter.mount("@local/evt-plugin", FIX_EVT_MODULE)).toBe("PERMISSION_RULE_INVALID");
		expect(api.plugins?.evt).toBe(undefined);
		expect(await api.subscriber.subscribe("manifest.data")).toBe("notify");
	});
});
