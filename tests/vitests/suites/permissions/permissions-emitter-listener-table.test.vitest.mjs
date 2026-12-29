/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-emitter-listener-table.test.vitest.mjs
 *	@Date: 2026-12-05T00:00:00-08:00 (1796457600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-06T03:47:07-08:00 (1796557627)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

import { shutdownTestApi } from "../../setup/test-teardown.mjs";
/**
 * @fileoverview #700 — what an emitter node's `listeners()` and `rawListeners()` hand a module back: the table they
 * read holds the code of whoever registered each listener, so the answer is held to the rules as the node's other
 * code members are. A module denied the emitter node is handed its own listener as itself, and every other one as a
 * stand-in every use of which is refused — its function body never runs, however the table was read (`listeners` or
 * `rawListeners`, an `on` or a `once` listener, a plain emitter node or one behind a composition layer). A module
 * allowed the node, and the host, get the functions themselves, and with the permission system disabled nothing is
 * held.
 *
 * @module tests/vitests/suites/permissions/permissions-emitter-listener-table
 */

import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs, TEST_DIRS, withSuppressedSlothletErrorOutput } from "../../setup/vitest-helper.mjs";

const DIR = TEST_DIRS.API_TEST_EMITTER_LISTENERS;

/** The caller module is closed to the whole callee. */
const DENY_CALLEE = [{ caller: "caller.**", target: "callee.**", effect: "deny" }];

/** The shapes that read a listener table of the callee's emitters. */
const TABLE_READS = [
	"radioListeners",
	"radioRawListeners",
	"radioOnceListeners",
	"radioOnceRawListeners",
	"hubListeners",
	"hubRawListeners"
];

describe.each(getMatrixConfigs())("Permissions > an emitter's listener table (#700) > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		api = await shutdownTestApi(api);
	});

	/**
	 * Build an instance over the fixture.
	 * @param {object} [permissions] - The permissions config.
	 * @returns {Promise<object>} The api.
	 */
	const build = async (permissions = { policy: "allow", rules: DENY_CALLEE }) => {
		api = await slothlet({ ...config, base: DIR, permissions });
		return api;
	};

	/**
	 * Load the callee's nodes and have them register their listeners.
	 * @returns {Promise<void>}
	 */
	const load = async () => {
		await api.callee.radio;
		await api.callee.hub;
		await api.callee.radio.register();
		await api.callee.hub.registerHub();
	};

	/**
	 * Run one shape in the caller module.
	 * @param {string} shape - The shape.
	 * @returns {Promise<{value?: *, error?: string}>} What it did.
	 */
	const attempt = (shape) => withSuppressedSlothletErrorOutput(() => api.caller.probe.attempt(shape));

	/** How many times the callee's listeners have run. */
	const runs = () => globalThis.__s700ListenerRuns ?? 0;

	it.each(TABLE_READS)(
		"a module denied the node is handed a listener that refuses every use, and none of its code runs: %s",
		async (shape) => {
			await build();
			await load();
			const before = runs();
			const answer = await attempt(shape);
			expect(answer.value.length, shape).toBe(1);
			expect(answer.value.kind, shape).toBe("function");
			expect(answer.value.result, shape).toEqual({ refused: "PERMISSION_DENIED" });
			expect(runs(), shape).toBe(before);
		}
	);

	it("a module denied the node still gets its own listener as itself", async () => {
		await build();
		await load();
		const before = globalThis.__s700OwnRuns ?? 0;
		const answer = await attempt("ownListener");
		expect(answer.value.found).toBe(true);
		expect(answer.value.result).toBe("own");
		expect(globalThis.__s700OwnRuns ?? 0).toBe(before + 1);
	});

	it("a listener a module handed another, registered again by the receiver, is held to the module that registered it first", async () => {
		await build({ policy: "allow", rules: [{ caller: "caller.**", target: "callee.hub.**", effect: "deny" }] });
		await load();
		await api.callee.radio.share();
		await api.callee.hub.registerShared();
		const before = globalThis.__s700SharedRuns ?? 0;
		const answer = await attempt("hubTable");
		// The receiver's own listener is held to its node, which the reader is denied.
		expect(answer.value.entries[0].name).toEqual({ refused: "PERMISSION_DENIED" });
		expect(answer.value.entries[0].result).toEqual({ refused: "PERMISSION_DENIED" });
		// The listener the receiver was handed is the handing module's code, and the reader may call that module's node:
		// handed as itself, its body runs.
		expect(answer.value.entries[1].name).toBe("sharedListener");
		expect(answer.value.entries[1].result).toBe("shared");
		expect(globalThis.__s700SharedRuns ?? 0).toBe(before + 1);
	});

	it.each(TABLE_READS)("a module allowed the node gets the listeners as themselves: %s", async (shape) => {
		await build({ policy: "allow", rules: [] });
		await load();
		const before = runs();
		const answer = await attempt(shape);
		expect(answer.value.length, shape).toBe(1);
		expect(answer.value.kind, shape).toBe("function");
		expect(answer.value.result, shape).toBe(
			shape.startsWith("radioOnce") ? "secret-once" : shape.startsWith("hub") ? "secret-hub" : "secret"
		);
		expect(runs(), shape).toBe(before + 1);
	});

	it("the host gets the listeners as themselves", async () => {
		await build();
		await load();
		const before = runs();
		const list = api.callee.radio.listeners("evt");
		expect(list).toHaveLength(1);
		expect(list[0]()).toBe("secret");
		expect(runs()).toBe(before + 1);
		const raw = api.callee.radio.rawListeners("evt");
		expect(raw).toHaveLength(1);
		expect(raw[0]()).toBe("secret");
	});

	it("nothing is held with the permission system disabled", async () => {
		await build({ mode: "disabled", rules: DENY_CALLEE });
		await load();
		const before = runs();
		const answer = await attempt("radioListeners");
		expect(answer.value.result).toBe("secret");
		expect(runs()).toBe(before + 1);
	});
});
