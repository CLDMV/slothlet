/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lifecycle/shut-down-refusals.test.vitest.mjs
 *	@Date: 2026-11-28T22:11:16-08:00 (1795932676)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-28T22:13:04-08:00 (1795932784)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A shut-down instance names the shutdown when it refuses a call (#1064).
 *
 * @description
 * After `shutdown()`, every call that refuses an instance which is not loaded throws `INSTANCE_SHUT_DOWN`, with the
 * same `operation` detail as before:
 *   - `api.slothlet.api.add()`    → `slothlet.api.add`
 *   - `api.slothlet.api.remove()` → `slothlet.api.remove`
 *   - `api.slothlet.api.reload()` → `slothlet.api.reload`
 *   - `api.slothlet.diag.api()`   → `slothlet.diag.api`
 * An instance that never loaded keeps `INSTANCE_NOT_LOADED`, and `restart()` after a shutdown still runs the instance
 * again. Each case runs on the async and the live runtime.
 *
 * @module tests/vitests/suites/lifecycle/shut-down-refusals
 */

process.env.SLOTHLET_INTERNAL_TEST_MODE = "true";

import { describe, it, expect } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { TEST_DIRS } from "../../setup/vitest-helper.mjs";

/**
 * Create an eager api on the standard fixture, with diagnostics on.
 * @param {"async"|"live"} runtime - The runtime.
 * @returns {Promise<object>} The api.
 * @example
 * const api = await makeApi("live");
 */
function makeApi(runtime) {
	return slothlet({ mode: "eager", runtime, base: TEST_DIRS.API_TEST, diagnostics: true, silent: true });
}

/**
 * Capture what a call throws or rejects with.
 * @param {Function} call - The call.
 * @returns {Promise<unknown>} The error, or undefined when the call succeeded.
 * @example
 * const error = await caught(() => api.slothlet.diag.api());
 */
async function caught(call) {
	try {
		await call();
	} catch (error) {
		return error;
	}
	return undefined;
}

describe.each(["async", "live"])("calls on a shut-down instance (%s runtime)", (runtime) => {
	const cases = [
		["api.slothlet.api.add()", (api) => api.slothlet.api.add("extra", TEST_DIRS.API_TEST), "slothlet.api.add"],
		["api.slothlet.api.remove()", (api) => api.slothlet.api.remove("math"), "slothlet.api.remove"],
		["api.slothlet.api.reload()", (api) => api.slothlet.api.reload("math"), "slothlet.api.reload"],
		["api.slothlet.diag.api()", (api) => api.slothlet.diag.api(), "slothlet.diag.api"]
	];

	it.each(cases)("%s throws INSTANCE_SHUT_DOWN with its operation", async (_name, call, operation) => {
		const api = await makeApi(runtime);
		await api.shutdown();
		const error = await caught(() => call(api));
		expect(error).toMatchObject({ code: "INSTANCE_SHUT_DOWN" });
		expect(error.message).toContain(`'${operation}'`);
		expect(error.message).not.toMatch(/Call load\(\) first/);
	});

	it("restart() after shutdown runs the instance again, and its calls work", async () => {
		const api = await makeApi(runtime);
		try {
			const before = await api.math.add(2, 3);
			await api.shutdown();
			await api.slothlet.restart();
			expect(await api.math.add(2, 3)).toBe(before);
			expect(api.slothlet.diag.api()).toBeDefined();
			await api.slothlet.api.add("extra", TEST_DIRS.API_TEST);
			expect(await api.extra.math.add(2, 3)).toBe(before);
			await api.slothlet.api.remove("extra");
			expect(api.extra).toBeUndefined();
		} finally {
			await api.shutdown();
		}
	});
});

describe.each(["async", "live"])("calls on an instance that never loaded (%s runtime)", (runtime) => {
	it("getAPI() of a fresh, never-loaded instance throws INSTANCE_NOT_LOADED", async () => {
		const api = await makeApi(runtime);
		try {
			const Engine = resolveWrapper(api.math).____slothlet.constructor;
			const fresh = new Engine();
			const error = await caught(() => fresh.getAPI());
			expect(error).toMatchObject({ code: "INSTANCE_NOT_LOADED" });
			expect(error.message).toContain("'slothlet.diag.api'");
		} finally {
			await api.shutdown();
		}
	});

	it("the api manager's refusals keep INSTANCE_NOT_LOADED for an instance that is not loaded and has not shut down", async () => {
		const api = await makeApi(runtime);
		const engine = resolveWrapper(api.math).____slothlet;
		const manager = engine.handlers.apiManager;
		engine.isLoaded = false;
		try {
			expect(await caught(() => manager.addApiComponent({ base: TEST_DIRS.API_TEST, apiPath: "extra" }))).toMatchObject({
				code: "INSTANCE_NOT_LOADED"
			});
			expect(await caught(() => manager.reloadApiComponent({ apiPath: "math" }))).toMatchObject({ code: "INSTANCE_NOT_LOADED" });
			expect(await caught(() => engine.getAPI())).toMatchObject({ code: "INSTANCE_NOT_LOADED" });
		} finally {
			engine.isLoaded = true;
			await api.shutdown();
		}
	});
});
