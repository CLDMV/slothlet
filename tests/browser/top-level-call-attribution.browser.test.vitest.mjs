/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/browser/top-level-call-attribution.browser.test.vitest.mjs
 *	@Date: 2026-12-28T00:40:00-08:00 (1798447200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-28T00:40:00-08:00 (1798447200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A call a file's top level makes as it loads, through an api the host handed it, is decided as the file's
 * module path in a real browser (docs/PERMISSIONS.md, "File-level code has its own permission path").
 *
 * @description
 * Fixture `api_test_top_level_call_browser`: the root holds `secret.mjs`; `mnt/q/w.mjs`, mounted at `mnt`, calls
 * `secret.get` through the host's api as it loads. Under a deny rule on its module path the call is refused.
 *
 * @module tests/browser/top-level-call-attribution.browser
 */

import { describe, it, expect, afterEach } from "vitest";
import { env } from "./helpers/browser-env.mjs";

const FIXTURE = "api_tests/api_test_top_level_call_browser";
const SETS = [
	{ name: "no rule", rules: [], expected: "S" },
	{
		name: "a deny rule on the module path",
		rules: [{ caller: "mnt.q.w", target: "secret.**", effect: "deny" }],
		expected: "PERMISSION_DENIED:mnt.q.w"
	}
];

describe.each(["async", "live"])("browser: a call a file's top level makes as it loads > %s", (runtime) => {
	let api;

	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = null;
		delete globalThis.__slothletTopLevelBrowserHost;
		delete globalThis.__slothletTopLevelBrowserLog;
	});

	it.each(SETS)("is decided as the file's module path, $name", async ({ rules, expected }) => {
		globalThis.__slothletTopLevelBrowserLog = [];
		api = await env.compose({
			fixture: FIXTURE,
			root: "api",
			files: ["secret.mjs"],
			options: { mode: "eager", runtime, permissions: { mode: "on", rules } }
		});
		globalThis.__slothletTopLevelBrowserHost = api;
		await api.slothlet.api.add("mnt", env.mountTarget(api, { from: "mnt", files: ["q/w.mjs"] }), { id: "mnt-mod" });
		expect(await api.mnt.q.w.f()).toBe(true);
		expect(globalThis.__slothletTopLevelBrowserLog).toEqual([expected]);
	});
});
