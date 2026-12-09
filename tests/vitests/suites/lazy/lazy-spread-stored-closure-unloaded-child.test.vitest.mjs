/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/lazy/lazy-spread-stored-closure-unloaded-child.test.vitest.mjs
 *	@Date: 2026-12-09T02:22:08-08:00 (1796811728)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-09T03:37:31-08:00 (1796816251)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview Spreading a loaded folder with an unloaded child from a closure a module stored for
 * the host lists the eager folder's keys on every runtime (#1245).
 *
 * @description
 * `alpha.mjs` stores a spread closure on a global for the host, with the api captured from the host's
 * call. The host calls it after `ns` has loaded with `ns/prim` still unloaded. The spread lists the
 * child's load as any folder listing does — the keys are the eager node's — and never throws
 * `REGISTRATION_OWNER_UNRESOLVED`: the registration the listing starts is the framework's own
 * fire-and-forget, which is no caller's registration to pin or refuse.
 *
 * A user `.then` registered from the same closure while the spread's child loads are pending is
 * still a caller's registration: pinned to the one pending load, and refused (`#1175`) when two
 * pending loads of distinct files cannot be told apart — exactly as before the fix.
 * @module tests/vitests/suites/lazy/lazy-spread-stored-closure-unloaded-child
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_lazy_spread_unloaded_child");
const GLOBAL_KEY = "spreadStoredClosure";

const configs = ["live", "async"].flatMap((runtime) =>
	[
		{ mode: "eager", name: "eager" },
		{ mode: "lazy", name: "lazy" }
	].map(({ mode, name }) => ({ runtime, mode, name: `${name} / ${runtime}` }))
);

describe.each(configs)(
	"a host-called stored closure spreads a loaded folder with an unloaded child (#1245) > $name",
	({ runtime, mode }) => {
		let api;

		afterEach(async () => {
			await api?.shutdown?.();
			api = null;
			delete globalThis[GLOBAL_KEY];
		});

		it("lists the eager folder's keys, without throwing", async () => {
			const eager = await slothlet({ base: FIXTURE, mode: "eager", runtime, silent: true });
			await eager.alpha(eager);
			const expected = Object.keys(globalThis[GLOBAL_KEY]());
			await eager.shutdown();
			delete globalThis[GLOBAL_KEY];

			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true });
			if (mode === "lazy") await api.ns.free;
			await api.alpha(api);
			expect(Object.keys(globalThis[GLOBAL_KEY]())).toEqual(expected);
		});
	}
);

describe("the same shape with the round-9 deny rules (#1245)", () => {
	const rules = [
		{ caller: "alpha.**", target: "tprim.**", effect: "deny" },
		{ caller: "alpha.**", target: "tns.**", effect: "deny" },
		{ caller: "alpha.**", target: "ns.prim.**", effect: "deny" },
		{ caller: "alpha.**", target: "ns.prim", effect: "deny" },
		{ caller: "alpha.**", target: "ns.vault.**", effect: "deny" },
		{ caller: "alpha.**", target: "ns.vault", effect: "deny" }
	];
	const options = { base: FIXTURE, runtime: "live", silent: true, permissions: { policy: "allow", rules } };
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
		delete globalThis[GLOBAL_KEY];
	});

	it("the spread answers without throwing, in eager and in lazy", async () => {
		// Eager has every child loaded, so the denied ones are redacted from the listing: the keys are the
		// eager node's. Lazy answers before the load, so its listing is the known gap design 58 D8 pins
		// (fixed by the design 58 build, #1221): before the load, a lazy folder lists unloaded children's
		// names whatever the rules say — names only, never values.
		api = await slothlet({ ...options, mode: "eager" });
		await api.alpha(api);
		expect(Object.keys(globalThis[GLOBAL_KEY]())).toEqual(["free", "vault"]);
		await api.shutdown();
		api = await slothlet({ ...options, mode: "lazy" });
		await api.ns.free;
		await api.alpha(api);
		expect(Object.keys(globalThis[GLOBAL_KEY]())).toEqual(["free", "prim", "vault"]);
		await api.shutdown();
		api = null;
	});

	it("a user `.then` from the closure is still pinned to the one pending load", async () => {
		api = await slothlet({ ...options, mode: "lazy" });
		await api.ns.free;
		await api.alpha(api);
		// The read starts prim's load — one pending load — and the closure's `.then` registers while it is:
		// pinned to that load, so the registration is allowed and the callback runs.
		void api.ns.prim;
		delete globalThis.spreadUserThenRan;
		expect(() => globalThis.spreadUserThen()).not.toThrow();
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(globalThis.spreadUserThenRan).toBe(true);
	});

	it("a user `.then` from the closure is still refused while two loads of distinct files are pending", async () => {
		api = await slothlet({ ...options, mode: "lazy" });
		await api.ns.free;
		await api.alpha(api);
		// The spread starts prim's and vault's loads — two pending loads of distinct files. A user
		// registration made from the closure then cannot be told a load to own it (#1175): refused,
		// never guessed. The framework's own suppression the spread starts is not a registration.
		globalThis[GLOBAL_KEY]();
		expect(() => globalThis.spreadUserThen()).toThrow(/REGISTRATION_OWNER_UNRESOLVED/);
	});
});

describe("a closure a module stored is called while a call of it is still pending (#1245)", () => {
	const options = { base: FIXTURE, silent: true };
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
		delete globalThis.pendingSpread;
	});

	it.each(["live", "async"])("reads the folder as eager does, on the %s runtime", async (runtime) => {
		const eager = await slothlet({ ...options, mode: "eager", runtime });
		await eager.alpha(eager);
		const expected = Object.keys(globalThis[GLOBAL_KEY]());
		await eager.shutdown();
		delete globalThis[GLOBAL_KEY];

		api = await slothlet({ ...options, mode: "lazy", runtime });
		await api.ns.free;
		// The module has loaded — its top level stored the closure on the global — and a call of it is
		// still pending: the host calls the closure mid-call, and its read of the folder answers as any
		// read of it does.
		const loading = api.pending();
		// The sleep is past the call's early phase so the closure's frame places on the pending call: on the
		// live runtime, whether identity resolves this way depends on call timing (see the load-timing note in
		// docs/CONTEXT-PROPAGATION.md), and a read made too early fails closed. The module's `await` holds the
		// call for 50ms, so the read is still mid-call here.
		await new Promise((resolve) => setTimeout(resolve, 25));
		expect(Object.keys(globalThis.pendingSpread())).toEqual(expected);
		await loading;
	});
});
