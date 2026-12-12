/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/context/scope-full-function-writes.test.vitest.mjs
 *	@Date: 2026-11-30T20:42:53-08:00 (1796100173)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-11-30T20:48:30-08:00 (1796100510)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Writes in a full-isolation scope to a function node's own properties, its `prototype`, or through a
 * descriptor's value stay in the scope, and the scope's views can be closed (#674).
 *
 * @description
 * The exact case from the issue, from module code through `self`: a class's own property, its prototype, a write
 * through `Object.getOwnPropertyDescriptor(...).value`, and a plain function's prototype. Each is read back inside the
 * scope and must be gone from the api after it, with and without the scope mounting a module first (a tree of its
 * own). `preventExtensions`, `seal` and `freeze` on the scope's views close them, as on plain objects, and the
 * instance stays open. Eager and lazy mode, async and live runtime, permissions off and on.
 * @module tests/vitests/suites/context/scope-full-function-writes
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve, join } from "node:path";
import slothlet from "@cldmv/slothlet";

const ROOT = resolve("api_tests/api_test_scope_function_writes");
const EXTRA = join(ROOT, "extra");

const MATRIX = [];
for (const mode of ["eager", "lazy"])
	for (const runtime of ["async", "live"])
		for (const permissions of [null, { policy: "allow" }]) MATRIX.push({ mode, runtime, permissions });

/**
 * The host with the victim mounted as a module of its own, its nodes loaded.
 * @param {object} settings - Mode, runtime and permissions.
 * @returns {Promise<object>} The api.
 */
async function boot({ mode, runtime, permissions }) {
	const api = await slothlet({ base: join(ROOT, "host"), mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
	await api.slothlet.api.add("victim", join(ROOT, "victim"), { id: "victim" });
	await api.victim.v.Account;
	await api.probe;
	return api;
}

/**
 * Whether none of the scope's writes reached the api.
 * @param {object} api - The api.
 * @returns {object} The api's reads after the scope.
 */
function after(api) {
	return {
		own: api.victim.v.Account.inScope,
		proto: api.victim.v.Account.prototype.inScope,
		desc: api.victim.v.Account.viaDesc,
		echo: api.victim.v.echo.prototype.inScope
	};
}

const INSIDE = { own: 1, proto: 1, desc: 1, echo: 1 };
const GONE = { own: undefined, proto: undefined, desc: undefined, echo: undefined };

describe.each(MATRIX)("full-isolation scope and function nodes ($mode, $runtime, permissions $permissions)", (settings) => {
	let api;
	afterEach(async () => {
		await api?.slothlet.shutdown();
		api = undefined;
	});

	it("keeps the issue's writes in a scope with no tree of its own", async () => {
		api = await boot(settings);
		expect(await api.probe.plain()).toEqual(INSIDE);
		expect(after(api)).toEqual(GONE);
	});

	it("keeps the issue's writes in a scope that mounted a module", async () => {
		api = await boot(settings);
		expect(await api.probe.forked(EXTRA)).toEqual(INSIDE);
		expect(after(api)).toEqual(GONE);
	});

	it("closes the scope's views with preventExtensions, seal and freeze, and leaves the api open", async () => {
		api = await boot(settings);
		const all = { preventExtensions: "ok", seal: "ok", freeze: "ok" };
		expect(await api.probe.close()).toEqual({ cfg: all, proto: all });
		expect(Object.isExtensible(api.victim.v.cfg)).toBe(true);
		expect(Object.isExtensible(api.victim.v.echo.prototype)).toBe(true);
	});
});
