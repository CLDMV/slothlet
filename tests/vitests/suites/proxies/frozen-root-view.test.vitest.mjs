/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/proxies/frozen-root-view.test.vitest.mjs
 *	@Date: 2026-12-11T01:22:14-08:00 (1796980934)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T01:34:32-08:00 (1796981672)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A frozen api read through a module's hook view, and a definition that fixes a member through a run's
 * view (#1265).
 *
 * @description
 * After the host freezes the api, a hook handler a module registered reads a top-level folder as the root holds it
 * fixed — the language requires that exact value of every reader, so the module's view puts no view of its own on it,
 * and the read answers instead of raising the engine's invariant `TypeError`. Inside a `run()`, a definition that
 * fixes a member (`configurable: false`) through the run's view is kept by the run as it was given, on the view's own
 * shell: the view answers it, and nothing of it reaches the instance — the same answer a node's view already gives,
 * which the root's view was missing.
 * @module tests/vitests/suites/proxies/frozen-root-view
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const FIXTURE = resolve("api_tests/api_test_frozen_root_view");

const configs = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

describe("as plain JavaScript does", () => {
	it("a handler handed a frozen object reads its members as the object holds them", () => {
		const frozen = Object.freeze({ math: { add: (a, b) => a + b } });
		let read = null;
		const onCall = (payload) => {
			read = payload.api.math;
			return undefined;
		};
		onCall({ api: frozen });
		expect(read).toBe(frozen.math);
	});

	it("a definition that fixes a member applies and reports as the language's", () => {
		const held = {};
		Object.defineProperty(held, "def", { value: 1, writable: false, enumerable: true, configurable: false });
		expect(held.def).toBe(1);
		expect(Object.getOwnPropertyDescriptor(held, "def")).toMatchObject({ value: 1, writable: false, configurable: false });
	});
});

describe.each(configs)(
	"a frozen api read through a module's hook view answers the root's own (#1265) > $mode/$runtime",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			await api?.shutdown?.();
			api = null;
		});

		it("a module's hook handler reads a top-level folder after the host freezes the api", async () => {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true, hook: true });
			await api.hookreg.register();
			const before = api.math;
			expect(before).toBeDefined();
			Object.freeze(api);
			expect(Object.isFrozen(api)).toBe(true);
			const after = api.math;
			expect(await api.math.add(1, 2)).toBe(3);
			expect(await api.hookreg.hookSummary()).toBe("read ok");
			expect(await api.hookreg.hookReadIs(after)).toBe(true);
		});
	}
);

describe.each(configs)(
	"a definition that fixes a member through a run's view is kept by the run (#1265) > $mode/$runtime",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			await api?.shutdown?.();
			api = null;
		});

		it("a non-configurable define on the run view's root applies to the run, not the instance", async () => {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true });
			let seen = null;
			await api.slothlet.context.run.self({}, (view) => {
				Object.defineProperty(view, "fixed", { value: 1, writable: false, enumerable: true, configurable: false });
				seen = { value: view.fixed, descriptor: Object.getOwnPropertyDescriptor(view, "fixed") };
			});
			expect(seen.value).toBe(1);
			expect(seen.descriptor).toMatchObject({ value: 1, writable: false, configurable: false });
			expect(api.fixed).toBeUndefined();
		});

		it("a non-configurable define on a node view applies to the run, not the instance", async () => {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true });
			// The node is loaded first: a definition through an unloaded lazy stand-in is a queued change, which is its own
			// answer, not the loaded node's view's.
			expect(await api.math.add(1, 2)).toBe(3);
			let seen = null;
			await api.slothlet.context.run.self({}, (view) => {
				Object.defineProperty(view.math, "fixed", { value: 2, writable: false, enumerable: true, configurable: false });
				seen = { value: view.math.fixed, descriptor: Object.getOwnPropertyDescriptor(view.math, "fixed") };
			});
			expect(seen.value).toBe(2);
			expect(seen.descriptor).toMatchObject({ value: 2, writable: false, configurable: false });
			expect(api.math.fixed).toBeUndefined();
		});

		it("a later run does not read what an earlier one fixed", async () => {
			api = await slothlet({ base: FIXTURE, mode, runtime, silent: true });
			await api.slothlet.context.run.self({}, (view) => {
				Object.defineProperty(view, "fixed", { value: 1, writable: false, enumerable: true, configurable: false });
			});
			let seen = null;
			await api.slothlet.context.run.self({}, (view) => {
				seen = { value: view.fixed, has: "fixed" in view };
			});
			expect(seen.value).toBeUndefined();
			expect(seen.has).toBe(false);
		});
	}
);
