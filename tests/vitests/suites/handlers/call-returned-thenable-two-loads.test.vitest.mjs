/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/handlers/call-returned-thenable-two-loads.test.vitest.mjs
 *	@Date: 2026-12-25T11:33:58-08:00 (1798227238)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T12:39:39-08:00 (1798231179)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A handed-back thenable whose `then` queues a callback while two different files are loading, on the live
 * runtime (#1369, #1175): code no module can be named for is refused, never guessed. Awaited inside a call it has one.
 *
 * @description
 * docs/CONTEXT-PROPAGATION.md, "Timers and queues a file starts while it loads". Inside a call, the
 * callback is held to the call awaiting and to the module that wrote `then`.
 *
 * @module tests/vitests/suites/handlers/call-returned-thenable-two-loads
 */

import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const FIXTURE = path.resolve("api_tests/api_test_1369_two_loads");
const RULES = [
	{ caller: "a.**", target: "b.**", effect: "allow" },
	{ caller: "b.**", target: "c.**", effect: "allow" }
];
const CONFIGS = [];
for (const hooks of [false, true]) for (const permissions of [false, true]) CONFIGS.push({ hooks, permissions });

describe.each(CONFIGS)("thenable then with two loads pending (#1369): hooks $hooks, permissions $permissions", ({ hooks, permissions }) => {
	let api = null;
	let pending = [];

	afterEach(async () => {
		for (const release of globalThis.twoLoadGates ?? []) release();
		await Promise.all(pending);
		pending = [];
		await api?.shutdown();
		api = null;
		delete globalThis.twoLoadGates;
		delete globalThis.twoLoadKept;
	});

	/**
	 * The fixture api, lazy and live.
	 * @returns {Promise<void>}
	 */
	async function load() {
		api = await slothlet({
			base: FIXTURE,
			mode: "lazy",
			runtime: "live",
			silent: true,
			hook: { enabled: hooks },
			...(permissions ? { permissions: { policy: "deny", rules: RULES } } : {})
		});
		api.b.keep();
	}

	/**
	 * What awaiting the thenable inside `a.go` has to answer: `b` may call `c` and `a` may not, so with permissions on it
	 * is refused by the rules, not by the registration.
	 * @returns {Promise<void>}
	 */
	async function expectHeldToAwaiter() {
		const answer = await api.a.go();
		if (permissions) expect(answer).toBe("PERMISSION_DENIED");
		else expect(answer).toBe("a.go");
	}

	/**
	 * Start both folders' loads and wait until each is held.
	 * @returns {Promise<void>}
	 */
	async function startBoth() {
		pending = [api.s1.m1.f(), api.s2.m2.f()].map((made) => Promise.resolve(made).catch((error) => error.code));
		while ((globalThis.twoLoadGates?.length ?? 0) < 2) await new Promise((resolve) => setImmediate(resolve));
	}

	it("awaited outside any call, the registration is refused", async () => {
		await load();
		await startBoth();

		await expect((async () => await api.b.microtaskThen())()).rejects.toThrow(/REGISTRATION_OWNER_UNRESOLVED/);
	});

	it("a function kept from a loaded file, run with nothing entered, is refused the same way", async () => {
		await load();
		await startBoth();

		await expect(
			new Promise((resolve, reject) =>
				queueMicrotask(() => {
					try {
						globalThis.twoLoadKept(resolve);
					} catch (error) {
						reject(error);
					}
				})
			)
		).rejects.toThrow(/REGISTRATION_OWNER_UNRESOLVED/);
	});

	it("awaited inside a call, the callback is held to the call awaiting", async () => {
		await load();
		await startBoth();

		await expectHeldToAwaiter();
	});

	it("awaited inside a call with nothing loading, it answers the same", async () => {
		await load();

		await expectHeldToAwaiter();
	});
});
