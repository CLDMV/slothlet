/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/build-window-cases.test.vitest.mjs
 *	@Date: 2027-01-01T00:00:00-08:00 (1798790400)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T16:09:11-08:00 (1798848551)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview The remaining #1408 cases: writes other code makes while an add or reload is in flight answer
 * the same as they do at any other time.
 *
 * @description
 * Case rows the build-window-writes suite does not carry, each asserting the OUTSIDE answer inside the window:
 * a module handed the api lands its root write and a module writing through self lands its own, an object a
 * module defines as a fixed member is refused (PERMISSION_MEMBER_FIXED_OBJECT), the added module freezing its
 * own node during its own load freezes its own object, a member it adds to its own exported object in a job
 * shows on the node, and the host's write to a node member inside a reload window stays. The gated module is
 * mounted in the base so a reload re-runs it at its gate.
 * @module tests/vitests/suites/permissions/build-window-cases
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

const ROOT = path.join(process.cwd(), "tmp", "build-window-cases");
const BASE = path.join(ROOT, "api");
const SLOW = path.join(ROOT, "slow");
const GATE = "__slothletBuildWindowCasesGate";

const STORE_SOURCE = `
export const held = 1;
`;

const DATA_SOURCE = `
export const k = 0;
`;

const OWNER_SOURCE = `
let heldApi;
export const box = { a: 1 };
export function take(instance) {
	heldApi = instance;
}
export function newKey() {
	heldApi.brandNew = { v: 1 };
}
export function fixObject() {
	Object.defineProperty(heldApi.store, "box", { value: { a: 1 }, writable: false, configurable: false });
}
`;

const ROOTLESS_SOURCE = `
import { self } from "@cldmv/slothlet/runtime";
export function setFresh() {
	self.freshKey = { v: 3 };
}
export function jobWrite() {
	Promise.resolve().then(() => {
		try {
			self.data.k = 5;
			globalThis.__slothletBuildWindowCasesJobOutside__ = "ok";
		} catch (error) {
			globalThis.__slothletBuildWindowCasesJobOutside__ = error?.code ?? String(error);
		}
	});
}
`;

const SLOW_SOURCE = `
import { self } from "@cldmv/slothlet/runtime";
const gate = globalThis.${GATE};
export const box = { a: 1 };
if (gate) {
	gate.started();
	Promise.resolve().then(() => {
		box.b = 2;
		Object.freeze(box);
		try {
			self.data.k = 5;
			globalThis.__slothletBuildWindowCasesInWindowWrite__ = "ok";
		} catch (error) {
			globalThis.__slothletBuildWindowCasesInWindowWrite__ = error?.code ?? String(error);
		}
	});
	await gate.wait;
}
export function hello() {
	return "hello";
}
export function tryWrite() {
	try {
		self.data.k = 5;
		return "ok";
	} catch (error) {
		return error?.code ?? String(error);
	}
}
`;

const GATED_SOURCE = `
const gate = globalThis.${GATE};
if (gate) {
	gate.started();
	await gate.wait;
}
export function hello() {
	return "hello";
}
`;

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	mkdirSync(path.join(BASE, "gate"), { recursive: true });
	mkdirSync(SLOW, { recursive: true });
	writeFileSync(path.join(BASE, "store.mjs"), STORE_SOURCE);
	writeFileSync(path.join(BASE, "data.mjs"), DATA_SOURCE);
	writeFileSync(path.join(BASE, "owner.mjs"), OWNER_SOURCE);
	writeFileSync(path.join(BASE, "rootless.mjs"), ROOTLESS_SOURCE);
	writeFileSync(path.join(BASE, "gate", "thing.mjs"), GATED_SOURCE);
	writeFileSync(path.join(SLOW, "thing.mjs"), SLOW_SOURCE);
});

afterAll(() => {
	delete globalThis[GATE];
	delete globalThis.__slothletBuildWindowCasesInWindowWrite__;
	delete globalThis.__slothletBuildWindowCasesJobOutside__;
	rmSync(ROOT, { recursive: true, force: true });
});

const CONFIGS = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) CONFIGS.push({ mode, runtime });

describe.each(CONFIGS)("the remaining #1408 window cases > $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		delete globalThis[GATE];
		api = await shutdownTestApi(api);
	});

	/**
	 * Arm the gate the module waits on while it loads or reloads.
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
	 * Start an add of the gated slow folder and wait until its load is in flight.
	 * @param {object} instance - The api the module is added to.
	 * @param {object} gate - The gate from `armGate`.
	 * @returns {Promise<{add: Promise<object>}>} The add's promise, once the window is open.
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

	/**
	 * Start a reload and wait until the gated base module's top level is in flight.
	 * @param {object} instance - The api to reload.
	 * @param {object} gate - The gate from `armGate`.
	 * @returns {Promise<{reload: Promise<object>}>} The reload's promise, once the window is open.
	 */
	function startReload(instance, gate) {
		const reloading = instance.slothlet.reload();
		const reached = Promise.race([
			gate.started.then(() => "started"),
			reloading.then(() => "reload-done-early"),
			new Promise((resolve) => setTimeout(() => resolve("timeout"), 15_000))
		]).then((outcome) => {
			if (outcome === "timeout") throw new Error("the reload never reached the gated module's top level");
			return { reload: reloading };
		});
		return reached;
	}

	it("root changes in the window answer as they do outside it", { timeout: 90_000 }, async () => {
		api = await slothlet({
			base: BASE,
			silent: true,
			mode,
			runtime,
			permissions: { mode: "on", policy: "allow", rules: [] }
		});
		await api.owner.take(api);
		// Outside the window: a module handed the api lands its root write, and a module writing through self lands its own.
		await api.owner.newKey();
		expect(api.brandNew.v).toBe(1);
		api.rootless.setFresh();
		expect(api.freshKey.v).toBe(3);

		const gate = armGate();
		const { add: adding } = await startAdd(api, gate);
		// In the window: the same writes land the same way.
		await api.owner.newKey();
		expect(api.brandNew.v).toBe(1);
		api.rootless.setFresh();
		expect(api.freshKey.v).toBe(3);
		gate.open();
		await adding;
	});

	it("an object a module defines as a fixed member in the window is refused, as it is outside it", { timeout: 90_000 }, async () => {
		api = await slothlet({
			base: BASE,
			silent: true,
			mode,
			runtime,
			permissions: { mode: "on", policy: "allow", rules: [] },
			// The fixed member is a close the default refuses (#1464): the option gives it back so the row meets the permissions answer.
			api: { mutations: { freeze: true } }
		});
		await api.owner.take(api);
		let outside = null;
		try {
			api.owner.fixObject();
		} catch (error) {
			outside = error?.code ?? String(error);
		}
		expect(outside).toBe("PERMISSION_MEMBER_FIXED_OBJECT");

		const gate = armGate();
		const { add: adding } = await startAdd(api, gate);
		let inside = null;
		try {
			api.owner.fixObject();
		} catch (error) {
			inside = error?.code ?? String(error);
		}
		expect(inside).toBe("PERMISSION_MEMBER_FIXED_OBJECT");
		gate.open();
		await adding;
	});

	it("a module freezing its own node during its own load freezes its own object", { timeout: 90_000 }, async () => {
		api = await slothlet({
			base: BASE,
			silent: true,
			mode,
			runtime,
			permissions: { mode: "on", policy: "allow", rules: [] }
		});
		const gate = armGate();
		const { add: adding } = await startAdd(api, gate);
		gate.open();
		await adding;
		// The added module froze its own exported object in a promise job it started at its top level, inside the window.
		await api.slow.thing;
		expect(Object.isFrozen(api.slow.thing.box)).toBe(true);
	});

	it("a member a module adds to its own exported object during its own load shows on the node", { timeout: 90_000 }, async () => {
		api = await slothlet({
			base: BASE,
			silent: true,
			mode,
			runtime,
			permissions: { mode: "on", policy: "allow", rules: [] }
		});
		const gate = armGate();
		const { add: adding } = await startAdd(api, gate);
		gate.open();
		await adding;
		// The added module added the member to its own exported object in a promise job inside the window.
		await api.slow.thing;
		expect(api.slow.thing.box.b).toBe(2);
	});

	it("the added module's own job write in the window answers as a job write answers outside it", { timeout: 90_000 }, async () => {
		api = await slothlet({
			base: BASE,
			silent: true,
			mode,
			runtime,
			// The deny on data.**:write is what the module's own write meets once it has loaded; the window must not exempt it.
			permissions: { mode: "on", policy: "allow", rules: [{ caller: "**", target: "data.**:write", effect: "deny" }] }
		});
		// Outside any window: a loaded module's bare promise job writing through self.
		await api.rootless.jobWrite();
		const outside = globalThis.__slothletBuildWindowCasesJobOutside__;

		const gate = armGate();
		const { add: adding } = await startAdd(api, gate);
		gate.open();
		await adding;
		// The added module wrote data.k = 5 in a promise job inside the window: refused, as the module's write
		// is once it has loaded — the write does not land and the recorded answer is not a success.
		const inside = globalThis.__slothletBuildWindowCasesInWindowWrite__;
		expect(inside).not.toBe("ok");
		expect(api.data.k).toBe(0);
		// The loaded module's own job write is refused too, so the window answers no softer than a loaded module's.
		expect(outside).not.toBe("ok");
	});

	it("the host's write to a node member inside a reload window stays, as it does outside it", { timeout: 90_000 }, async () => {
		api = await slothlet({
			base: BASE,
			silent: true,
			mode,
			runtime,
			permissions: { mode: "on", policy: "allow", rules: [] }
		});
		api.data.k = 9;
		expect(api.data.k).toBe(9);

		const gate = armGate();
		const { reload: reloading } = await startReload(api, gate);
		api.data.k = 9;
		gate.open();
		await reloading;
		expect(api.data.k).toBe(9);
	});
});
