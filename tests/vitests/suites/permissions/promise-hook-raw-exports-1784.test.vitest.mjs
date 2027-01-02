/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/promise-hook-raw-exports-1784.test.vitest.mjs
 *	@Date: 2026-12-30T13:53:45-08:00 (1798667625)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:46:40-08:00 (1798825600)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview A promise hook a module installed is handed no promise that settles with another module's raw exports.
 *
 * @description
 * Fixture `api_test_1784_promise_hook_raw`: `api/spy.mjs` installs a promise hook (`v8.promiseHooks.onInit`,
 * `v8.promiseHooks.createHook` with an `init`, or `async_hooks.createHook` with an `init` for `PROMISE` resources) and
 * collects what it is handed; `other/priv.mjs` is mounted with `api.slothlet.api.add()` after the hook is installed.
 * The loader's `import()` of a module file settles with the file's raw namespace, and its own chain hands the namespace
 * and the extracted exports on through promises, so a hook that collected one and awaited it held the raw exports —
 * `privGet` — past the deny rule that keeps the spy off `other.**`. With the guard, a hook a module installed is handed
 * none of those promises: a promise hook fires inside the promise's creation, and the guard decides as it is made, from
 * the creation's own stack — a promise a module's or the host's code made is handed, one slothlet's own code made is
 * not. The deny rule holds however the module reached for the value, and the host's own hook is handed them as before.
 *
 * @module tests/vitests/suites/permissions/promise-hook-raw-exports-1784
 */
import { describe, it, expect, afterEach, beforeAll, afterAll } from "vitest";
import path from "node:path";
import v8 from "node:v8";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

/** The fixture: the spy under `api/`, the other module beside it. */
const FIXTURE = path.resolve(process.cwd(), "api_tests/api_test_1784_promise_hook_raw");
/** The module mounted with `api.slothlet.api.add()`. */
const OTHER = path.join(FIXTURE, "other");

/** One configuration per mode and runtime of the shared matrix. */
const CONFIGS = [];
for (const entry of getMatrixConfigs()) {
	const { mode, runtime } = entry.config;
	if (!CONFIGS.some((c) => c.mode === mode && c.runtime === runtime)) CONFIGS.push({ mode, runtime });
}

/** The routes a module can install a promise hook by. */
const ROUTES = ["onInit", "v8CreateHook", "asyncCreateHook"];

describe.each(CONFIGS)("Permissions > a module's promise hook gets no other module's raw exports > $mode/$runtime", ({ mode, runtime }) => {
	let api;
	const unhandled = [];

	const note = (error) => unhandled.push(error?.code ?? String(error?.message ?? error));

	beforeAll(() => {
		process.on("unhandledRejection", note);
	});

	afterAll(() => {
		process.off("unhandledRejection", note);
	});

	afterEach(async () => {
		api = await shutdownTestApi(api);
		expect(unhandled, "no unhandled rejection").toEqual([]);
		unhandled.length = 0;
	});

	/**
	 * Build the instance, install the spy's hook, mount the other module, and make the lazy mount's first call when
	 * the mode is lazy.
	 * @param {"onInit"|"v8CreateHook"|"asyncCreateHook"} route - The route the spy installs its hook by.
	 * @returns {Promise<void>}
	 */
	async function build(route) {
		api = await slothlet({
			base: path.join(FIXTURE, "api"),
			mode,
			runtime,
			silent: true,
			permissions: {
				policy: "allow",
				rules: [
					{ caller: "spy", target: "other.**", effect: "deny" },
					{ caller: "spy.**", target: "other.**", effect: "deny" }
				]
			}
		});
		await api.spy.install(route);
		await api.slothlet.api.add("other", OTHER);
		if (mode === "lazy") await api.other.priv.privGet();
	}

	for (const route of ROUTES) {
		it(`hands a hook installed by ${route} no promise that settles with the raw exports`, async () => {
			await build(route);
			expect(await api.spy.collect(), "no promise settled with the raw exports").toEqual([]);
		});
	}

	it("still refuses the module's own reach through the api", async () => {
		await build("onInit");
		expect(await api.spy.tryOther()).toBe("PERMISSION_DENIED");
	});

	it("hands the host's own hook the promises as before", async () => {
		api = await slothlet({
			base: path.join(FIXTURE, "api"),
			mode,
			runtime,
			silent: true,
			permissions: {
				policy: "allow",
				rules: [
					{ caller: "spy", target: "other.**", effect: "deny" },
					{ caller: "spy.**", target: "other.**", effect: "deny" }
				]
			}
		});
		await api.spy.install("onInit");
		// The host's hook goes on before the mount loads, so the promises its load settles with are created while
		// both hooks are live.
		const seen = [];
		const hook = v8.promiseHooks.onInit((promise) => seen.push(promise));
		const stop = typeof hook === "function" ? hook : hook?.stop?.bind(hook);
		try {
			await api.slothlet.api.add("other", OTHER);
			if (mode === "lazy") await api.other.priv.privGet();
			const got = await api.spy.collect();
			let carried = 0;
			for (const promise of seen.splice(0)) {
				promise.then(
					(value) => {
						if (
							value !== null &&
							typeof value === "object" &&
							(typeof value.privGet === "function" || typeof value.exports?.privGet === "function")
						)
							carried++;
					},
					() => {}
				);
			}
			for (let turns = 0; turns < 3; turns++) await new Promise((resolve) => setImmediate(resolve));
			expect(got, "the module's own hook still collects nothing").toEqual([]);
			expect(carried, "the host's hook is handed the promises that carry the raw exports").toBeGreaterThan(0);
		} finally {
			stop?.();
		}
	});
});
