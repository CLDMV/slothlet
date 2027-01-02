/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-emitter-registrar-host.test.vitest.mjs
 *	@Date: 2026-12-22T03:42:31-08:00 (1797939751)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-22T08:23:28-08:00 (1797956608)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1588 — a host listener registered through an emitter node (`api.bus.plain.on(...)`): the host made
 * the call, and the host has no permission boundaries, so the listener runs as the host on both runtimes — no rule
 * holds it, whichever rule touches the node, the module its body reads, or neither, and it runs the same inside and
 * outside a `run()`.
 *
 * @module tests/vitests/suites/permissions/permissions-emitter-registrar-host
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_emitter_registrar_host");

/** The shapes of emitter node, alone in its file or with named exports beside it. */
const SHAPES = ["plain", "lay"];

/** The methods the host registers a listener through, each one of the node's own registering methods. */
const REGISTRARS = {
	on: (node, listener) => node.on("evt", listener),
	once: (node, listener) => node.once("evt", listener),
	prependListener: (node, listener) => node.prependListener("evt", listener),
	prependOnceListener: (node, listener) => node.prependOnceListener("evt", listener),
	addListener: (node, listener) => node.addListener("evt", listener)
};

/** One row per shape and registering method. */
const SHAPE_REGISTRARS = SHAPES.flatMap((shape) => Object.keys(REGISTRARS).map((registrar) => [shape, registrar]));

/** A rule the node's standing refuses the read the listener's body makes. */
const RULES_BUS_VAULT = [{ caller: "bus.**", target: "vault.**", effect: "deny" }];

/** A rule on what the body reads, held by a module that is not acting here. */
const RULES_VAULT = [{ caller: "guest.**", target: "vault.**", effect: "deny" }];

/** A rule on the emitter node itself, held by a module that is not acting here. */
const RULES_BUS = [{ caller: "guest.**", target: "bus.**", effect: "deny" }];

/** A rule touching neither the node nor the module the body reads. */
const RULES_NEITHER = [{ caller: "guest.**", target: "nobody.**", effect: "deny" }];

describe.each(getMatrixConfigs())("Permissions > a host listener registered through an emitter node (#1588) > $name", ({ config }) => {
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
		globalThis.__registrarHostRuns = 0;
		globalThis.__registrarHostResults = [];
		globalThis.__registrarHostPending = 0;
	});

	/**
	 * Build an instance over the fixture.
	 * @param {Array<{caller: string, target: string, effect: string}>|null} rules - The rules, or `null` for the
	 *   permission system off.
	 * @returns {Promise<object>} The api.
	 */
	const build = async (rules) => {
		api = await slothlet({ ...config, base: DIR, ...(rules ? { permissions: { policy: "allow", rules } } : {}) });
		return api;
	};

	/**
	 * The emitter node the host registers on, reached through the node.
	 * @param {string} shape - The emitter node, `"plain"` or `"lay"`.
	 * @returns {Promise<*>} The node.
	 */
	const nodeOf = async (shape) => (shape === "plain" ? api.bus.plain : api.bus.lay);

	/**
	 * The host's listener: its body reads the vault module through the api the host holds, so what the read answers
	 * tells what the listener runs as. Awaited so a lazy resolver's deferred read settles inside the listener's own
	 * run, and every run is marked on `globalThis`.
	 * @returns {Function} The listener.
	 */
	const listener = () =>
		async function hostListener() {
			globalThis.__registrarHostRuns = (globalThis.__registrarHostRuns ?? 0) + 1;
			globalThis.__registrarHostPending = (globalThis.__registrarHostPending ?? 0) + 1;
			const results = (globalThis.__registrarHostResults ??= []);
			try {
				const value = await api.vault.box.get();
				results.push(value);
				return value;
			} catch (error) {
				const code = error?.code ?? error?.message;
				results.push(code);
				return code;
			} finally {
				globalThis.__registrarHostPending -= 1;
			}
		};

	/**
	 * Have the host register its listener on an emitter node, through the node.
	 * @param {string} shape - The emitter node.
	 * @param {string} registrar - The registering method.
	 * @param {Function} fn - The listener.
	 * @returns {Promise<void>}
	 */
	const register = async (shape, registrar, fn) => {
		REGISTRARS[registrar](await nodeOf(shape), fn);
	};

	/**
	 * Have the host emit the event the listener sits on, and wait for the listener's own run to settle: the listener
	 * awaits its guarded read, so its answer is in only once its run is done.
	 * @param {string} shape - The emitter node.
	 * @returns {Promise<void>}
	 */
	const emit = async (shape) => {
		(await nodeOf(shape)).emit("evt");
		while ((globalThis.__registrarHostPending ?? 0) > 0) await new Promise((resolve) => setImmediate(resolve));
	};

	/** How many times the registered listener has run. */
	const runs = () => globalThis.__registrarHostRuns ?? 0;

	/** What the listener's body answered on its last run. */
	const lastResult = () => globalThis.__registrarHostResults?.[globalThis.__registrarHostResults.length - 1] ?? null;

	it.each(SHAPE_REGISTRARS)("a host listener registered through the node runs as the host: %s via %s", async (shape, registrar) => {
		await build(RULES_BUS_VAULT);
		const fn = listener();
		await register(shape, registrar, fn);
		const before = runs();
		await emit(shape);
		// The host registered it, so no rule holds the listener: the body's read answers as the host's.
		expect(runs(), `${shape} via ${registrar}`).toBe(before + 1);
		expect(lastResult(), `${shape} via ${registrar}`).toBe("vault");
	});

	it.each(SHAPES)("a rule on what the body reads does not hold a listener the host registered through the node: %s", async (shape) => {
		await build(RULES_VAULT);
		await register(shape, "on", listener());
		const before = runs();
		await emit(shape);
		// The rule refuses a module the rule names, and the host is not one: the listener runs as the host.
		expect(runs(), shape).toBe(before + 1);
		expect(lastResult(), shape).toBe("vault");
	});

	it.each(SHAPES)("a rule on the emitter node does not hold a listener the host registered through it: %s", async (shape) => {
		await build(RULES_BUS);
		await register(shape, "on", listener());
		const before = runs();
		await emit(shape);
		// The rule refuses a module the rule names, and the host is not one: the listener runs as the host.
		expect(runs(), shape).toBe(before + 1);
		expect(lastResult(), shape).toBe("vault");
	});

	it.each(SHAPES)("a rule touching neither the node nor what the body reads leaves a host listener alone: %s", async (shape) => {
		await build(RULES_NEITHER);
		await register(shape, "on", listener());
		const before = runs();
		await emit(shape);
		expect(runs(), shape).toBe(before + 1);
		expect(lastResult(), shape).toBe("vault");
	});

	it.each(SHAPES)("with the permission system off a host listener registered through the node runs and reads: %s", async (shape) => {
		await build(null);
		await register(shape, "on", listener());
		const before = runs();
		await emit(shape);
		expect(runs(), shape).toBe(before + 1);
		expect(lastResult(), shape).toBe("vault");
	});

	it.each(SHAPES)("a host listener registered through the node inside a run runs as the host: %s", async (shape) => {
		await build(RULES_BUS_VAULT);
		const fn = listener();
		// Registered while a run the host opened is active, and emitted after the run has returned.
		await api.slothlet.context.run({ user: "host" }, async () => {
			await register(shape, "on", fn);
		});
		const before = runs();
		await emit(shape);
		expect(runs(), shape).toBe(before + 1);
		expect(lastResult(), shape).toBe("vault");
	});

	/** The module-triggered emits, and whether the emit is made inside a run the host opened. */
	const TRIGGERS = {
		"a module sets the emit off": async (shape, inRun) => {
			const fire = () => api.guest.g.emit(shape);
			await (inRun ? api.slothlet.context.run({ user: "host" }, fire) : fire());
		},
		"the host's own emit runs inside a module's call": async (shape, inRun) => {
			const node = await nodeOf(shape);
			const fire = () => api.guest.g.callHost(() => node.emit("evt"));
			await (inRun ? api.slothlet.context.run({ user: "host" }, fire) : fire());
		}
	};

	/** The rules a host listener is not held to, under either name the ruling names. */
	const RULES_SETS = { "guest.** -> vault.**": RULES_VAULT, "bus.** -> vault.**": RULES_BUS_VAULT };

	/** Whether the emit is made inside a run the host opened. */
	const RUNS = { "outside a run": false, "inside a run": true };

	/** One row of the module-triggered matrix. */
	const TRIGGER_CASES = Object.keys(TRIGGERS).flatMap((trigger) =>
		Object.keys(RUNS).flatMap((run) => Object.keys(RULES_SETS).flatMap((rule) => SHAPES.map((shape) => [trigger, run, rule, shape])))
	);

	/** Wait out the listener's own run once a trigger has fired. */
	const settle = async () => {
		while ((globalThis.__registrarHostPending ?? 0) > 0) await new Promise((resolve) => setImmediate(resolve));
	};

	it.each(TRIGGER_CASES)(
		"a listener the host registered through the node at top level runs as the host whoever sets the emit off: %s, %s, %s, %s",
		async (trigger, run, rule, shape) => {
			await build(RULES_SETS[rule]);
			await register(shape, "on", listener());
			const before = runs();
			await TRIGGERS[trigger](shape, RUNS[run]);
			await settle();
			// The host registered it, so it runs as the host: no rule holds it, and the module the emit came from
			// decides nothing about it.
			expect(runs(), `${trigger}, ${run}, ${rule}, ${shape}`).toBe(before + 1);
			expect(lastResult(), `${trigger}, ${run}, ${rule}, ${shape}`).toBe("vault");
		}
	);

	it.each(TRIGGER_CASES)(
		"a listener the host registered through the node inside a module's call runs as the host whoever sets the emit off: %s, %s, %s, %s",
		async (trigger, run, rule, shape) => {
			await build(RULES_SETS[rule]);
			// Registered while the host's own code runs inside a call a module made, synchronously in that call, and
			// emitted by a module.
			await api.guest.g.callHost(() => REGISTRARS.on(shape === "plain" ? api.bus.plain : api.bus.lay, listener()));
			const before = runs();
			await TRIGGERS[trigger](shape, RUNS[run]);
			await settle();
			expect(runs(), `${trigger}, ${run}, ${rule}, ${shape}`).toBe(before + 1);
			expect(lastResult(), `${trigger}, ${run}, ${rule}, ${shape}`).toBe("vault");
		}
	);
});
