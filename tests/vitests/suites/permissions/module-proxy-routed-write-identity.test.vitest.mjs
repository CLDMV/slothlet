/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/module-proxy-routed-write-identity.test.vitest.mjs
 *	@Date: 2026-12-20T21:46:57-08:00 (1797832017)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T21:52:15-08:00 (1797832335)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write routed to a module's own Proxy, and the prototype ask beside it, run as the module.
 *
 * @description
 * The node is the self-named `spx`, whose default is a module's own Proxy over a function and which holds a named
 * export beside it, so the node's value is the composition layer over the Proxy. A member the layer forwards is the
 * Proxy's own: the host's assignment and definition of one reach the Proxy's own `set` and `defineProperty` traps,
 * and the prototype ask reaches its `getPrototypeOf` trap. Each of those traps runs as the module: `metadata.self()`
 * inside it names `spx`, and `metadata.caller()` names no leaf — the host's own write (docs/PERMISSIONS.md). What the
 * write hands the trap is the value the writer wrote, handed to the module as it wrote it, never a wrapper of
 * slothlet's.
 */
import { describe, it, expect, afterAll } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { record, reset } from "../../../../api_tests/api_test_module_proxy_traps/callable-api/spx/spx.mjs";

const BASE = resolve("api_tests/api_test_module_proxy_traps/callable-api");

/** Who the module's traps saw, for the host's own write. @type {string} */
const HOST = JSON.stringify({ self: "spx", caller: null });

let api;

afterAll(async () => {
	await api?.shutdown().catch(() => {});
});

describe("a write the layer over a module's own Proxy forwards runs the Proxy's own trap as the module", () => {
	it("an assignment runs its set with the value the host wrote, as the module", async () => {
		api ??= await slothlet({
			base: BASE,
			mode: "eager",
			runtime: "async",
			silent: true,
			permissions: { mode: "on", policy: "allow", rules: [] }
		});
		reset();
		api.spx.a = 2;
		// The engine's own write on the receiver follows the `set` a Proxy answers with, as plain JS's does: the
		// receiver is a Proxy, so `Reflect.set` of it defines the member on the receiver, and the Proxy's own
		// `defineProperty` runs beside its `set`, as the module again.
		expect([...record]).toEqual(["set:a", "set-value:2", `set-who:${HOST}`, "defineProperty:a", `define-who:${HOST}`]);
	});

	it("a definition runs its defineProperty as the module", async () => {
		reset();
		Object.defineProperty(api.spx, "a", { __proto__: null, value: 3, writable: true, enumerable: true, configurable: true });
		expect([...record]).toEqual(["defineProperty:a", `define-who:${HOST}`]);
	});

	it("the prototype ask runs its getPrototypeOf as the module", async () => {
		reset();
		expect(Object.getPrototypeOf(api.spx)).toBe(Function.prototype);
		expect([...record]).toEqual(["getPrototypeOf", `proto-who:${HOST}`]);
	});
});
