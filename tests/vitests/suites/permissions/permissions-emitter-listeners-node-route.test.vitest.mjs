/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-emitter-listeners-node-route.test.vitest.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T01:06:22-08:00 (1797757582)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #700 / #1761 — the listener table of an emitter a module reads as a node of its own: an emitter default
 * alone in its file, one with a named export beside it (a layer), one in an object default with and without a named
 * export beside it, and one emitter both a layered and a plain node hold. A module the rules refuse the leaf that
 * registered a listener is handed that listener as a stand-in every use of which is refused, its body never running,
 * through `listeners` and `rawListeners` alike; its own listener comes back as itself, and a module the rules allow, the
 * host, and every module with the permission system disabled get the functions themselves. The emitter's other
 * listener methods are gated the same with a layer as without one. Eager and lazy mode, async and live runtime.
 *
 * @module tests/vitests/suites/permissions/permissions-emitter-listeners-node-route
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";
import { withSuppressedSlothletErrorOutput } from "../../setup/vitest-helper.mjs";

const BASE = resolve("api_tests/api_test_emitter_listeners_node_route/api");
const DENY_REGISTRAR = [{ caller: "guest.**", target: "registrar.**", effect: "deny" }];
const MATRIX = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) MATRIX.push({ mode, runtime });

/** Each emitter the guest reads, and where the host reaches it. */
const EMITTERS = {
	layAlone: (api) => api.lay.alone,
	plainAlone: (api) => api.plain.alone,
	layNest: (api) => api.lay.nest.bus,
	plainNest: (api) => api.plain.nest.bus,
	sharedLay: (api) => api.shared.lay,
	sharedPlain: (api) => api.shared.plain
};
const READS = [];
for (const name of Object.keys(EMITTERS)) for (const reader of ["listeners", "rawListeners"]) READS.push([name, reader]);

/** The emitter's listener methods, each called by the guest on a layered and a plain emitter. */
const METHODS = [
	"once",
	"off",
	"removeListener",
	"rawListeners",
	"prependListener",
	"prependOnceListener",
	"removeAllListeners",
	"setMaxListeners",
	"addListener",
	"eventNames",
	"getMaxListeners",
	"listenerCount"
];

describe.each(MATRIX)("Permissions > an emitter node's listener table (#700, #1761) > $mode / $runtime", (settings) => {
	let api;

	afterEach(async () => {
		await api?.registrar.reg.clear();
		await api?.slothlet.shutdown();
		api = undefined;
	});

	/**
	 * Boot the fixture, load every node and register the registrar's listeners.
	 * @param {object} permissions - The permissions config.
	 * @returns {Promise<void>}
	 */
	const boot = async (permissions) => {
		api = await slothlet({ base: BASE, mode: settings.mode, runtime: settings.runtime, silent: true, permissions });
		for (const [folder, file] of [
			["lay", "alone"],
			["plain", "alone"],
			["lay", "nest"],
			["plain", "nest"],
			["shared", "lay"],
			["shared", "plain"],
			["mixed", "lay"],
			["mixed", "plain"],
			["registrar", "reg"],
			["guest", "probe"]
		])
			await api[folder][file];
		await api.registrar.reg.register();
	};

	/** How many times the registrar's listeners have run. */
	const runs = () => globalThis.__s1761Runs ?? 0;

	it.each(READS)("a module refused the registering leaf is handed a listener that refuses every use: %s.%s", async (name, reader) => {
		await boot({ policy: "allow", rules: DENY_REGISTRAR });
		const before = runs();
		const answer = await withSuppressedSlothletErrorOutput(() => api.guest.probe.table(name, reader));
		expect(answer).toEqual({ length: 1, kind: "function", result: { refused: "PERMISSION_DENIED" } });
		expect(runs()).toBe(before);
	});

	it.each(READS)("a module refused the registering leaf gets its own listener as itself: %s.%s", async (name, reader) => {
		await boot({ policy: "allow", rules: DENY_REGISTRAR });
		expect(await api.guest.probe.own(name, reader)).toEqual({ found: true, result: "own" });
	});

	it.each(READS)("a module the rules allow gets the listeners themselves: %s.%s", async (name, reader) => {
		await boot({ policy: "allow", rules: [] });
		const before = runs();
		expect(await api.guest.probe.table(name, reader)).toEqual({ length: 1, kind: "function", result: "secret" });
		expect(runs()).toBe(before + 1);
	});

	it.each(READS)("the host gets the listeners themselves: %s.%s", async (name, reader) => {
		await boot({ policy: "allow", rules: DENY_REGISTRAR });
		const before = runs();
		const list = EMITTERS[name](api)[reader]("evt");
		expect(list).toHaveLength(1);
		expect(list[0]()).toBe("secret");
		expect(runs()).toBe(before + 1);
	});

	it.each(READS)("nothing is held with the permission system disabled: %s.%s", async (name, reader) => {
		await boot({ mode: "disabled", rules: DENY_REGISTRAR });
		const before = runs();
		expect(await api.guest.probe.table(name, reader)).toEqual({ length: 1, kind: "function", result: "secret" });
		expect(runs()).toBe(before + 1);
	});

	it.each(METHODS)("a module denied the emitter is refused %s, with a layer as without one", async (method) => {
		await boot({
			policy: "allow",
			rules: [
				{ caller: "guest.**", target: "mixed.lay.**", effect: "deny" },
				{ caller: "guest.**", target: "mixed.plain.**", effect: "deny" }
			]
		});
		const layered = await withSuppressedSlothletErrorOutput(() => api.guest.probe.method("mixedLay", method));
		const plain = await withSuppressedSlothletErrorOutput(() => api.guest.probe.method("mixedPlain", method));
		expect(plain).toEqual({ error: "PERMISSION_DENIED" });
		expect(layered).toEqual(plain);
	});

	it.each(METHODS)("a module the rules allow calls %s, with a layer as without one", async (method) => {
		await boot({ policy: "allow", rules: [] });
		expect(await api.guest.probe.method("mixedPlain", method)).toEqual({ ok: true });
		expect(await api.guest.probe.method("mixedLay", method)).toEqual({ ok: true });
	});
});
