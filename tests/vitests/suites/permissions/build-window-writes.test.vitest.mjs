/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/build-window-writes.test.vitest.mjs
 *	@Date: 2026-12-30T00:00:00-08:00 (1798617600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T02:41:47-08:00 (1798800107)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A write made while an `add()` is still running is checked as one made at any other time
 * (#1408): while a module the api mounts awaits at its top level, the build is in flight, and a write other
 * code makes in that window must not be taken for the build's own.
 *
 * @description
 * The wrong answers stay after the add has finished: a write the host makes in the window is not held to the
 * rules a guest module reads under, a `defineProperty` of an object is not taken as a node, and a `delete` the
 * host makes in the window does not take the module's functions off the tree. A fourth row guards the
 * read-only case: an assignment over a read-only member throws in the window as it does outside it. Three rows
 * after it carry the other half: the framework's own writes outside a build — the carry into a run's copy and the
 * put-back after a run — make a node the rules are checked on, so a denied module stays denied and a full run's
 * changes stay in the run.
 *
 * Fixture (written at run time): `store.mjs` is the module the rules deny a guest; `guest.mjs` reads through
 * `self`; `slow/thing.mjs` is the added module and waits on a gate while it loads (a top-level await), so the
 * build is in flight across the window; `d1/d2/leaf.mjs` + `vault.mjs` are the delete rows' modules.
 * @module tests/vitests/suites/permissions/build-window-writes
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const ROOT = path.join(process.cwd(), "tmp", "build-window-writes");
const BASE = path.join(ROOT, "api");
const SLOW = path.join(ROOT, "slow");
const EXTRA = path.join(ROOT, "extra");
const GATE = "__slothletBuildWindowWritesGate";

const STORE_SOURCE = `
export const held = 1;
`;

const DATA_SOURCE = `
export const k = 1;
`;

const GUEST_SOURCE = `
import { self } from "@cldmv/slothlet/runtime";
export async function read(name) {
	return self.store[name]?.secret;
}
`;

const MOD_SOURCE = `
import { self } from "@cldmv/slothlet/runtime";
export async function runset(value) {
	self.data.k = value;
	return self.data.k;
}
export async function bumpStoreSecret(value) {
	self.store.w.secret = value;
	return self.store.w.secret;
}
`;

const EXTRA_SOURCE = `
export const e = 1;
`;

const SLOW_SOURCE = `
const gate = globalThis.${GATE};
if (gate) {
	gate.started();
	await gate.wait;
}
export function hello() {
	return "hello";
}
`;

const LEAF_SOURCE = `
import { self } from "@cldmv/slothlet/runtime";
export function give() {
	return () => self.vault.secret();
}
`;

const VAULT_SOURCE = `
export function secret() {
	return "SECRET";
}
`;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	mkdirSync(path.join(BASE, "d1", "d2"), { recursive: true });
	mkdirSync(SLOW, { recursive: true });
	mkdirSync(EXTRA, { recursive: true });
	writeFileSync(path.join(BASE, "store.mjs"), STORE_SOURCE);
	writeFileSync(path.join(BASE, "data.mjs"), DATA_SOURCE);
	writeFileSync(path.join(BASE, "guest.mjs"), GUEST_SOURCE);
	writeFileSync(path.join(BASE, "mod.mjs"), MOD_SOURCE);
	writeFileSync(path.join(BASE, "d1", "d2", "leaf.mjs"), LEAF_SOURCE);
	writeFileSync(path.join(BASE, "vault.mjs"), VAULT_SOURCE);
	writeFileSync(path.join(SLOW, "thing.mjs"), SLOW_SOURCE);
	writeFileSync(path.join(EXTRA, "e.mjs"), EXTRA_SOURCE);
});

afterAll(() => {
	delete globalThis[GATE];
	rmSync(ROOT, { recursive: true, force: true });
});

const CONFIGS = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) CONFIGS.push({ mode, runtime });

describe.each(CONFIGS)("a write while an add is in flight is checked (#1408) > $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		delete globalThis[GATE];
		api = await shutdownTestApi(api);
	});

	/**
	 * Arm the gate the added module waits on while it loads.
	 * @returns {{started: Promise<void>, open: function(): void}} The gate.
	 */
	function armGate() {
		let started;
		let open;
		const gate = {
			started: new Promise((resolve) => {
				started = resolve;
			}),
			open: () => open()
		};
		globalThis[GATE] = {
			started: () => started(),
			wait: new Promise((resolve) => {
				open = resolve;
			})
		};
		return gate;
	}

	/**
	 * Start adding the gated slow module to the instance, and wait until its load is in flight.
	 * @param {object} instance - The api the module is added to.
	 * @param {object} gate - The gate from `armGate`.
	 * @returns {Promise<object>} The add's promise.
	 */
	function startAdd(instance, gate) {
		const adding = instance.slothlet.api.add("slow", SLOW);
		const reached = Promise.race([
			gate.started.then(() => "started"),
			adding.then(() => "add-done-early"),
			new Promise((resolve) => setTimeout(() => resolve("timeout"), 15_000))
		]).then((outcome) => {
			if (outcome === "timeout") throw new Error("the added module never reached its top level");
			return { add: adding };
		});
		return reached;
	}

	it("a write made before the add is denied the guest, and the same write in the window is denied too", { timeout: 60_000 }, async () => {
		api = await slothlet({
			base: BASE,
			silent: true,
			mode,
			runtime,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "guest.**", target: "store.**", effect: "deny" }] }
		});
		await api.store;
		api.store.before = { secret: 1 };
		await expect(api.guest.read("before")).rejects.toMatchObject({ code: "PERMISSION_DENIED" });

		const gate = armGate();
		const { add: adding } = await startAdd(api, gate);
		api.store.during = { secret: 1 };
		gate.open();
		await adding;
		await expect(api.guest.read("during")).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
	});

	it("a defineProperty of an object in the window makes a node the guest is denied, not a plain value", { timeout: 60_000 }, async () => {
		api = await slothlet({
			base: BASE,
			silent: true,
			mode,
			runtime,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "guest.**", target: "store.**", effect: "deny" }] }
		});
		const gate = armGate();
		const { add: adding } = await startAdd(api, gate);
		Object.defineProperty(api.store, "defed", { value: { secret: 1 }, writable: true, configurable: true });
		gate.open();
		await adding;
		await expect(api.guest.read("defed")).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
	});

	it("an assignment over a read-only member in the window throws, as it does outside it", { timeout: 60_000 }, async () => {
		api = await slothlet({
			base: BASE,
			silent: true,
			mode,
			runtime,
			permissions: { mode: "on", policy: "allow", rules: [] },
			// The row's setup fixes the member non-configurable, a close the default refuses (#1464): the option gives it back.
			api: { mutations: { freeze: true } }
		});
		await api.store;
		Object.defineProperty(api.store, "fixed", { value: 1, writable: false, configurable: false });
		expect(() => {
			api.store.fixed = 2;
		}).toThrow(TypeError);

		const gate = armGate();
		const { add: adding } = await startAdd(api, gate);
		expect(() => {
			api.store.fixed = 2;
		}).toThrow(TypeError);
		gate.open();
		await adding;
		expect(api.store.fixed).toBe(1);
	});

	it("a delete the host makes in the window takes the module's functions off the tree", { timeout: 60_000 }, async () => {
		api = await slothlet({
			base: BASE,
			silent: true,
			mode,
			runtime,
			permissions: { mode: "on", policy: "allow", rules: [] }
		});
		const made = await api.d1.d2.leaf.give();

		const gate = armGate();
		const { add: adding } = await startAdd(api, gate);
		delete api.d1;
		gate.open();
		await adding;

		let denied = null;
		try {
			made();
		} catch (caught) {
			denied = caught;
		}
		expect(denied?.code).toBe("PERMISSION_DENIED");
		expect(api.d1).toBeUndefined();
	});

	it("a denied module reads the value a run's own copy carries, not the raw one", { timeout: 60_000 }, async () => {
		api = await slothlet({
			base: BASE,
			silent: true,
			mode,
			runtime,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "guest.**", target: "store.**", effect: "deny" }] }
		});
		await api.store.held;
		api.store.w = { secret: 1 };
		await expect(
			api.slothlet.context.run({}, async () => {
				await api.slothlet.api.add("extra", EXTRA);
				return api.guest.read("w");
			})
		).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
	});

	it("a module's write to the carried value in a full run stays in the run", { timeout: 60_000 }, async () => {
		api = await slothlet({
			base: BASE,
			silent: true,
			mode,
			runtime,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "guest.**", target: "store.**", effect: "deny" }] }
		});
		await api.store.held;
		api.store.w = { secret: 1 };
		await expect(
			api.slothlet.context.run({}, async () => {
				await api.slothlet.api.add("extra", EXTRA);
				return api.mod.bumpStoreSecret(99);
			})
		).resolves.toBe(99);
		expect(api.store.w.secret).toBe(1);
	});

	it("a denied module reads the value put back after a run and a reload", { timeout: 60_000 }, async () => {
		api = await slothlet({
			base: BASE,
			silent: true,
			mode,
			runtime,
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "guest.**", target: "store.**", effect: "deny" }] }
		});
		await api.store.held;
		await api.data.k;
		api.store.w = { secret: 1 };
		await api.slothlet.context.run({}, async () => api.mod.runset(4));
		await api.slothlet.api.reload("store");
		await expect(api.guest.read("w")).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
	});
});
