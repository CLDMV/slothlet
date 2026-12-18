/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/api-add-under-own-proxy.test.vitest.mjs
 *	@Date: 2026-12-18T08:25:36-08:00 (1797611136)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T09:01:23-08:00 (1797613283)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's `api.add` under its own Proxy member is refused with caller `'null'` (#1548).
 * @description
 * With permissions on, a module that mounts a folder under a member of its own export whose value is a
 * Proxy is refused in the async runtime with `PERMISSION_DENIED` naming caller `'null'` and the node
 * under the Proxy (`data2.deep.l2`). The live runtime allows it, and a mount at a path beside the Proxy
 * works in every runtime: the add's own walk down to the node is not a call by an unknown caller and is
 * not checked as one.
 * @module tests/vitests/suites/permissions/api-add-under-own-proxy
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const API = resolve("api_tests/api_test_1548_add_under_own_proxy/api");
const MODS = resolve("api_tests/api_test_1548_add_under_own_proxy/mods");

const matrix = ["eager", "lazy"].flatMap((mode) =>
	["async", "live"].flatMap((runtime) =>
		[
			{ name: "permissions off", permissions: null },
			{ name: "permissions on", permissions: { policy: "allow" } }
		].map((entry) => ({ mode, runtime, ...entry }))
	)
);

let api;
afterEach(async () => {
	await api?.shutdown?.();
	api = null;
});

describe.each(matrix)("api.add under a module's own Proxy member ($mode, $runtime, $name)", ({ mode, runtime, permissions }) => {
	const load = async () => {
		api = await slothlet({ base: API, mode, runtime, silent: true, ...(permissions ? { permissions } : {}) });
	};

	it("a module mounts a folder under its own Proxy member", async () => {
		await load();
		const moduleID = await api.data2.mountUnderProxy(MODS);
		expect(typeof moduleID).toBe("string");
		expect(await api.data2.deep.l2.mod.hello()).toBe("hello");
	});

	it("a module mounts the same folder beside the Proxy member", async () => {
		await load();
		const moduleID = await api.data2.mountBeside(MODS);
		expect(typeof moduleID).toBe("string");
		expect(await api.data2.deep.mod.hello()).toBe("hello");
	});

	it("a module mounts under a Proxy member whose traps answer a function", async () => {
		await load();
		const moduleID = await api.data2.mountUnderTrappedProxy(MODS);
		expect(typeof moduleID).toBe("string");
		expect(await api.data2.deep.l3.fn.mod.hello()).toBe("hello");
	});
});
