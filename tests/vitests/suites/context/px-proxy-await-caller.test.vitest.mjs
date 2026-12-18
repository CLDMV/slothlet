/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/px-proxy-await-caller.test.vitest.mjs
 *	@Date: 2026-12-18T02:59:14-08:00 (1797591554)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T03:31:22-08:00 (1797593482)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A Proxy-exported instance's call after an `await` is refused with no rule against it (#1480).
 *
 * In lazy mode on the live runtime, a module whose file exports a class instance through its own `Proxy` calls
 * another module's leaf. A member that calls the leaf once is answered; one that `await`s and calls the leaf twice
 * is refused with `PERMISSION_DENIED` even with `policy: "allow"` and no rules — and once another member of the
 * folder has been called, every member that awaits before calling the leaf is refused the same way. Eager mode and
 * the async runtime answer correctly, and plain class instances and function exports are fine.
 *
 * Fixture: `api_tests/api_test_1480_px_await_caller` — `px` (the `Proxy`-exported instance), `plain` (the same
 * instance without the `Proxy`), `hop` (the leaf that reports its caller).
 */
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const BASE = new URL("../../../../api_tests/api_test_1480_px_await_caller/api", import.meta.url).pathname;

/**
 * Call a member, reporting what it gave or the code it threw.
 * @param {function(): Promise<*>} call - The call.
 * @returns {Promise<string>} What it gave, or the error code.
 */
const attempt = async (call) => {
	try {
		return String(await call());
	} catch (error) {
		return error.code ?? error.message;
	}
};

describe.each([
	{ mode: "lazy", runtime: "live" },
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "async" }
])("a Proxy-exported instance's call after an await (#1480) — $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	it("answers a member that awaits and calls the leaf twice when the rules allow everything", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules: [] } });
		expect(await attempt(() => api.px.before())).toBe("px");
		expect(await attempt(() => api.px.nested())).toBe("px|px");
	});

	it("answers a member that awaits and calls the leaf twice after another member of the folder has been called", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules: [] } });
		expect(await attempt(() => api.px.before())).toBe("px");
		expect(await attempt(() => api.px.nested())).toBe("px|px");
	});

	it("answers the same shape on a plain class instance with no Proxy", async () => {
		api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules: [] } });
		expect(await attempt(() => api.plain.nested())).toBe("plain|plain");
	});
});
