/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/api-add-under-own-proxy.test.vitest.mjs
 *	@Date: 2026-12-18T08:25:36-08:00 (1797611136)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-18T21:47:58-08:00 (1797659278)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's `api.add` under its own Proxy member is not checked as a call by an unknown caller (#1548), and a walked Proxy trap's outbound reach runs as the module whose code the trap is.
 * @description
 * With permissions on, a module that mounts a folder under a member of its own export whose value is a
 * Proxy works in every runtime: the add's own walk down to the node is not a call by an unknown caller and
 * is not checked as one. A `policy: "deny"` on `secret.**` leaves every one of those mounts working. The
 * walk's own reads are the framework's bookkeeping; the code the walked Proxy's traps themselves run is
 * not — it is the module's own code handed out to the walk, so it runs as that module (`data2`), and the
 * path's own policy decides what it may reach:
 *
 * - Under `policy: "allow"`, a trap that calls `self.secret.peek()` or reads the other module's getter
 *   `self.secret.vault.acc` while the add walks is permitted (`data2 → secret.**` is allowed), and the
 *   mount lands and answers.
 * - Under a deny rule on `secret.**`, the eager runtimes refuse the mount during the add with
 *   `PERMISSION_DENIED`. The lazy runtimes queue the call behind materialization, the add completes, and
 *   the refusal surfaces as a floating unhandled rejection — that lazy case is #1705, not pinned here.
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
			{ name: "permissions on", permissions: { policy: "allow" } },
			{
				name: "permissions deny secret",
				permissions: { policy: "allow", rules: [{ caller: "**", target: "secret.**", effect: "deny" }] }
			}
		].map((entry) => ({ mode, runtime, ...entry }))
	)
);

// The rows about what the walked Proxy's traps reach run only where the gates are on: with permissions off nothing
// checks the reach, and the pin is the gate's verdict, not a structural one. The refusal rows run only in the
// eager runtimes — in the lazy runtimes the call queues behind materialization, the add completes, and the
// refusal surfaces as a floating unhandled rejection (#1705). The allowance rows run under the allow policy in
// every runtime, where the trap's reach is permitted and the mount lands.
const refusalMatrix = matrix.filter((entry) => entry.mode === "eager" && entry.name === "permissions deny secret");
const allowanceMatrix = matrix.filter((entry) => entry.name === "permissions on");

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

describe.each(refusalMatrix)(
	"api.add under a module's own Proxy member whose trap reaches another module, refused ($mode, $runtime, $name)",
	({ mode, runtime, permissions }) => {
		const load = async () => {
			api = await slothlet({ base: API, mode, runtime, silent: true, permissions });
		};

		it("a module mounts under a Proxy member whose trap calls another module", async () => {
			await load();
			await expect(api.data2.mountUnderCallingProxy(MODS)).rejects.toThrow(/PERMISSION_DENIED/);
		});

		it("a module mounts under a Proxy member whose trap reads another module's getter", async () => {
			await load();
			await expect(api.data2.mountUnderGetterProxy(MODS)).rejects.toThrow(/PERMISSION_DENIED/);
		});
	}
);

describe.each(allowanceMatrix)(
	"api.add under a module's own Proxy member whose trap reaches another module, allowed ($mode, $runtime, $name)",
	({ mode, runtime, permissions }) => {
		const load = async () => {
			api = await slothlet({ base: API, mode, runtime, silent: true, permissions });
		};

		it("a trap calling another module during the walk does not refuse the mount", async () => {
			await load();
			const moduleID = await api.data2.mountUnderCallingProxy(MODS);
			expect(typeof moduleID).toBe("string");
			expect(await api.data2.deep.l4.mod.hello()).toBe("hello");
		});

		it("a trap reading another module's getter during the walk does not refuse the mount", async () => {
			await load();
			const moduleID = await api.data2.mountUnderGetterProxy(MODS);
			expect(typeof moduleID).toBe("string");
			expect(await api.data2.deep.l5.mod.hello()).toBe("hello");
		});
	}
);
