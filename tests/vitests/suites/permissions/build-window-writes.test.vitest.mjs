/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/build-window-writes.test.vitest.mjs
 *	@Date: 2026-12-30T00:00:00-08:00 (1798617600)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-02T01:57:34-08:00 (1798883854)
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
 * changes stay in the run. The loading-write half: a write a file's loading top level makes on the live runtime is
 * refused as unattributed, as the async runtime refuses it (#2581), while a write the host makes in the window and
 * an instance the loading file starts stay allowed.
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
export const obj = { top: 1, deep: { n: 1 }, gone: 1 };
export const own = (key) => (key === "deep.n" ? obj.deep?.n : obj[key]);
export const put = (value) => {
	obj.store = value;
	return "put";
};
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

// An unmounted helper the loading top level imports from beside the api root; it is no module of the
// instance's, so its code answers through whoever runs it.
const HELPER_SOURCE = `
const record = (name, run) => {
	try {
		const made = run();
		globalThis.LW_R.push(name + ":" + (typeof made === "function" ? "fn" : String(made)));
	} catch (error) {
		globalThis.LW_R.push(name + ":" + (error.code ?? error.name));
	}
};
export const fillSync = (api, key) => {
	record("set", () => Reflect.set(api.data.obj, key, 5));
	record("pin", () => api.slothlet.pin(() => 1));
	record("bind", () => api.slothlet.bind(() => 1));
};
export async function fill(api, key) {
	await 0;
	fillSync(api, key);
}
export async function fillCb(api, f) {
	await 0;
	f();
}
`;

const TOOLS_SOURCE = `
import { self } from "@cldmv/slothlet/runtime";
export async function fill(key) {
	await 0;
	try {
		Reflect.set(self.data.obj, key, 5);
		globalThis.LW_R.push("set:true");
	} catch (error) {
		globalThis.LW_R.push("set:" + (error.code ?? error.name));
	}
}
`;

const JOB_BODY = `
const node = globalThis.LW_NODE, root = globalThis.LW_ROOT, kind = globalThis.LW_KIND;
const tryWrite = (run) => {
	try {
		globalThis.LW_R.push(String(run()));
	} catch (error) {
		globalThis.LW_R.push(error.code ?? error.name);
	}
};
if (node) {
	if (kind === "set") tryWrite(() => Reflect.set(node, "store", 5));
	if (kind === "object") tryWrite(() => Reflect.set(node, "store", { a: 5 }));
	if (kind === "define") tryWrite(() => Reflect.defineProperty(node, "store", { value: 5, writable: true, enumerable: true, configurable: true }));
	if (kind === "delete") tryWrite(() => Reflect.deleteProperty(node, "gone"));
	if (kind === "root") tryWrite(() => Reflect.set(root, "fresh", 5));
	if (kind === "hostfn") tryWrite(() => globalThis.LW_HOSTFN());
	if (kind === "afterawait") {
		await null;
		await new Promise((resolve) => setTimeout(resolve, 5));
		tryWrite(() => Reflect.set(node, "store", 5));
	}
	if (kind === "wait") {
		globalThis.LW_STARTED();
		await globalThis.LW_GATE;
	}
	if (kind === "event") {
		try {
			await globalThis.LW_API.slothlet.event.emit("ping", 1);
		} catch (error) {
			globalThis.LW_R.push("emit:" + (error.code ?? error.name));
		}
	}
	if (kind === "hook") {
		try {
			await globalThis.LW_API.data.own("top");
		} catch (error) {
			globalThis.LW_R.push("hook:" + (error.code ?? error.name));
		}
	}
	if (kind === "pinned") {
		try {
			globalThis.LW_PINNED();
		} catch (error) {
			globalThis.LW_R.push(error.code ?? error.name);
		}
	}
	if (kind === "filepin") {
		const write = () => {
			try {
				Reflect.set(node, "store", 5);
				globalThis.LW_R.push("wrote");
			} catch (error) {
				globalThis.LW_R.push(error.code ?? error.name);
			}
		};
		try {
			globalThis.LW_PINNED = globalThis.LW_API.slothlet.pin.caller(write);
			globalThis.LW_R.push("pin-ok");
		} catch (error) {
			globalThis.LW_R.push("pin:" + (error.code ?? error.name));
		}
		write();
	}
	if (kind === "pin") tryWrite(() => globalThis.LW_API.slothlet.pin(() => Reflect.set(node, "store", 5)));
	if (kind === "pincaller") tryWrite(() => globalThis.LW_API.slothlet.pin.caller(() => Reflect.set(node, "store", 5)));
	if (kind === "pinas") tryWrite(() => globalThis.LW_API.slothlet.pin.as("data")(() => Reflect.set(node, "store", 5)));
	if (kind === "pinbind") tryWrite(() => globalThis.LW_API.slothlet.bind(() => Reflect.set(node, "store", 5)));
	if (kind === "hostpin") {
		try {
			await globalThis.LW_PINNED_RUN();
		} catch (error) {
			globalThis.LW_R.push(error.code ?? error.name);
		}
	}
	if (kind === "filefn") {
		try {
			await globalThis.LW_PINNED_RUN(() => Reflect.set(node, "store", 5));
		} catch (error) {
			globalThis.LW_R.push(error.code ?? error.name);
		}
	}
	if (kind === "filepinas") {
		try {
			await globalThis.LW_PINNED_RUN(() => {
				globalThis.LW_R.push(typeof globalThis.LW_API.slothlet.pin.as("data")(() => 1) === "function" ? "fn" : "no");
			});
		} catch (error) {
			globalThis.LW_R.push(error.code ?? error.name);
		}
	}
	if (kind === "disabledpins") {
		for (const [name, make] of [
			["pin", () => globalThis.LW_API.slothlet.pin(() => 1)],
			["pin.caller", () => globalThis.LW_API.slothlet.pin.caller(() => 1)],
			["bind", () => globalThis.LW_API.slothlet.bind(() => 1)]
		]) {
			try {
				const made = make();
				globalThis.LW_R.push(name + ":" + (typeof made === "function" ? "fn" : "no"));
			} catch (error) {
				globalThis.LW_R.push(name + ":" + (error.code ?? error.name));
			}
		}
	}
}
export const z = 1;
export const lateRun = () => Reflect.set(node, "store", 5);
`;

const WRITE_BODY = `
import { fillSync, fill, fillCb } from "../lib/fill.mjs";
const node = globalThis.LW_NODE, root = globalThis.LW_ROOT, kind = globalThis.LW_KIND;
const tryWrite = (run) => {
	try {
		globalThis.LW_R.push(String(run()));
	} catch (error) {
		globalThis.LW_R.push(error.code ?? error.name);
	}
};
const tryMake = (name, make) => {
	try {
		const made = make();
		globalThis.LW_R.push(name + ":" + (typeof made === "function" ? "fn" : "no"));
	} catch (error) {
		globalThis.LW_R.push(name + ":" + (error.code ?? error.name));
	}
};
if (node) {
	if (kind === "set") tryWrite(() => Reflect.set(node, "store", 5));
	if (kind === "object") tryWrite(() => Reflect.set(node, "store", { a: 5 }));
	if (kind === "define") tryWrite(() => Reflect.defineProperty(node, "store", { value: 5, writable: true, enumerable: true, configurable: true }));
	if (kind === "delete") tryWrite(() => Reflect.deleteProperty(node, "gone"));
	if (kind === "root") tryWrite(() => Reflect.set(root, "fresh", 5));
	if (kind === "hostfn") tryWrite(() => globalThis.LW_HOSTFN());
	if (kind === "afterawait") {
		await null;
		await new Promise((resolve) => setTimeout(resolve, 5));
		tryWrite(() => Reflect.set(node, "store", 5));
	}
	if (kind === "wait") {
		globalThis.LW_STARTED();
		await globalThis.LW_GATE;
	}
	if (kind === "event") {
		try {
			await globalThis.LW_API.slothlet.event.emit("ping", 1);
		} catch (error) {
			globalThis.LW_R.push("emit:" + (error.code ?? error.name));
		}
	}
	if (kind === "hook") {
		try {
			await globalThis.LW_API.data.own("top");
		} catch (error) {
			globalThis.LW_R.push("hook:" + (error.code ?? error.name));
		}
	}
	if (kind === "pinned") {
		try {
			globalThis.LW_PINNED();
		} catch (error) {
			globalThis.LW_R.push(error.code ?? error.name);
		}
	}
	if (kind === "filepin") {
		const write = () => {
			try {
				Reflect.set(node, "store", 5);
				globalThis.LW_R.push("wrote");
			} catch (error) {
				globalThis.LW_R.push(error.code ?? error.name);
			}
		};
		try {
			globalThis.LW_PINNED = globalThis.LW_API.slothlet.pin.caller(write);
			globalThis.LW_R.push("pin-ok");
		} catch (error) {
			globalThis.LW_R.push("pin:" + (error.code ?? error.name));
		}
		write();
	}
	if (kind === "pin") tryWrite(() => globalThis.LW_API.slothlet.pin(() => Reflect.set(node, "store", 5)));
	if (kind === "pincaller") tryWrite(() => globalThis.LW_API.slothlet.pin.caller(() => Reflect.set(node, "store", 5)));
	if (kind === "pinas") tryWrite(() => globalThis.LW_API.slothlet.pin.as("data")(() => Reflect.set(node, "store", 5)));
	if (kind === "pinbind") tryWrite(() => globalThis.LW_API.slothlet.bind(() => Reflect.set(node, "store", 5)));
	if (kind === "hostpin") {
		try {
			await globalThis.LW_PINNED_RUN();
		} catch (error) {
			globalThis.LW_R.push(error.code ?? error.name);
		}
	}
	if (kind === "filefn") {
		try {
			await globalThis.LW_PINNED_RUN(() => Reflect.set(node, "store", 5));
		} catch (error) {
			globalThis.LW_R.push(error.code ?? error.name);
		}
	}
	if (kind === "filepinas") {
		try {
			await globalThis.LW_PINNED_RUN(() => {
				globalThis.LW_R.push(typeof globalThis.LW_API.slothlet.pin.as("data")(() => 1) === "function" ? "fn" : "no");
			});
		} catch (error) {
			globalThis.LW_R.push(error.code ?? error.name);
		}
	}
	if (kind === "disabledpins") {
		for (const [name, make] of [
			["pin", () => globalThis.LW_API.slothlet.pin(() => 1)],
			["pin.caller", () => globalThis.LW_API.slothlet.pin.caller(() => 1)],
			["bind", () => globalThis.LW_API.slothlet.bind(() => 1)]
		]) {
			try {
				const made = make();
				globalThis.LW_R.push(name + ":" + (typeof made === "function" ? "fn" : "no"));
			} catch (error) {
				globalThis.LW_R.push(name + ":" + (error.code ?? error.name));
			}
		}
	}
	if (kind === "hostjob") {
		// The host started this work before the add and it holds on its gate until the top level opens it, so
		// the work runs while the top level waits for it — directly, through Promise.all or inside its own
		// async function.
		globalThis.LW_HOSTWAIT = async () => {
			await globalThis.LW_READY;
		};
		globalThis.LW_OPEN();
		if (globalThis.LW_SHAPE === "direct") await globalThis.LW_READY;
		else if (globalThis.LW_SHAPE === "all") await Promise.all([globalThis.LW_READY]);
		else await globalThis.LW_HOSTWAIT();
	}
	if (kind === "hostcalled") {
		try {
			await globalThis.LW_HOSTFN();
		} catch (error) {
			globalThis.LW_R.push(error.code ?? error.name);
		}
	}
	if (kind === "pinnedasync") {
		try {
			await globalThis.LW_PINNED_RUN();
		} catch (error) {
			globalThis.LW_R.push(error.code ?? error.name);
		}
	}
	if (kind === "afterawaitpins") {
		await null;
		await new Promise((resolve) => setTimeout(resolve, 5));
		tryWrite(() => Reflect.set(node, "store", 5));
		for (const [name, make] of [
			["pin", () => globalThis.LW_API.slothlet.pin(() => 1)],
			["pin.caller", () => globalThis.LW_API.slothlet.pin.caller(() => 1)],
			["pin.as", () => globalThis.LW_API.slothlet.pin.as("data")(() => 1)],
			["bind", () => globalThis.LW_API.slothlet.bind(() => 1)]
		]) {
			try {
				const made = make();
				globalThis.LW_R.push(name + ":" + (typeof made === "function" ? "fn" : "no"));
			} catch (error) {
				globalThis.LW_R.push(name + ":" + (error.code ?? error.name));
			}
		}
	}
	if (kind === "ownasyncfn") {
		const go = async () => {
			await 0;
			tryWrite(() => Reflect.set(node, "store", 5));
			tryMake("pin", () => globalThis.LW_API.slothlet.pin(() => 1));
			tryMake("bind", () => globalThis.LW_API.slothlet.bind(() => 1));
		};
		await go();
	}
	if (kind === "helpersync") {
		fillSync(globalThis.LW_API, "store");
	}
	if (kind === "helpercb") {
		await fillCb(globalThis.LW_API, () => {
			tryWrite(() => Reflect.set(node, "store", 5));
			tryMake("pin", () => globalThis.LW_API.slothlet.pin(() => 1));
			tryMake("bind", () => globalThis.LW_API.slothlet.bind(() => 1));
		});
	}
	if (kind === "helperown") {
		await fill(globalThis.LW_API, "store");
	}
	if (kind === "mounted") {
		await globalThis.LW_API.tools.fill("store");
	}
}
export const z = 1;
export const lateRun = () => Reflect.set(node, "store", 5);
`;

const APP_SOURCE = `
import slothlet from "@cldmv/slothlet";
if (globalThis.LW_INNER) {
	const inner = await slothlet({ base: globalThis.LW_INNER, mode: globalThis.LW_MODE, runtime: "live", silent: true, permissions: { mode: "on", policy: "allow", rules: [] } });
	await inner.in.own();
	try {
		inner.in.k.n = 7;
		inner.added = 1;
		globalThis.LW_NESTED = [inner.in.k.n, await inner.in.own(), inner.added];
	} catch (error) {
		globalThis.LW_NESTED = error?.code ?? String(error);
	}
	await inner.slothlet.shutdown();
}
export const ok = 1;
`;

const INNER_SOURCE = `
export const k = { n: 1 };
export const own = () => k.n;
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

const BOOT = path.join(ROOT, "boot");
const BOOT_LATER = path.join(ROOT, "boot-later");
const APP = path.join(ROOT, "app");
const INNER = path.join(ROOT, "inner");

beforeAll(() => {
	rmSync(ROOT, { recursive: true, force: true });
	mkdirSync(BASE, { recursive: true });
	mkdirSync(path.join(BASE, "d1", "d2"), { recursive: true });
	mkdirSync(SLOW, { recursive: true });
	mkdirSync(EXTRA, { recursive: true });
	mkdirSync(BOOT, { recursive: true });
	mkdirSync(path.join(BOOT_LATER, "sub"), { recursive: true });
	mkdirSync(path.join(ROOT, "lib"), { recursive: true });
	mkdirSync(APP, { recursive: true });
	mkdirSync(INNER, { recursive: true });
	writeFileSync(path.join(BASE, "store.mjs"), STORE_SOURCE);
	writeFileSync(path.join(BASE, "data.mjs"), DATA_SOURCE);
	writeFileSync(path.join(BASE, "guest.mjs"), GUEST_SOURCE);
	writeFileSync(path.join(BASE, "mod.mjs"), MOD_SOURCE);
	writeFileSync(path.join(BASE, "d1", "d2", "leaf.mjs"), LEAF_SOURCE);
	writeFileSync(path.join(BASE, "vault.mjs"), VAULT_SOURCE);
	writeFileSync(path.join(SLOW, "thing.mjs"), SLOW_SOURCE);
	writeFileSync(path.join(EXTRA, "e.mjs"), EXTRA_SOURCE);
	writeFileSync(path.join(BOOT, "boot.mjs"), WRITE_BODY);
	writeFileSync(path.join(BOOT_LATER, "sub", "job.mjs"), JOB_BODY);
	writeFileSync(path.join(ROOT, "lib", "fill.mjs"), HELPER_SOURCE);
	writeFileSync(path.join(BASE, "tools.mjs"), TOOLS_SOURCE);
	writeFileSync(path.join(APP, "main.mjs"), APP_SOURCE);
	writeFileSync(path.join(INNER, "in.mjs"), INNER_SOURCE);
});

afterAll(() => {
	delete globalThis[GATE];
	rmSync(ROOT, { recursive: true, force: true });
});

const CONFIGS = [];
for (const mode of ["eager", "lazy"]) for (const runtime of ["async", "live"]) CONFIGS.push({ mode, runtime });

/** The permission settings the pinned-callback rows run under. */
const PERMS = [
	["on", { mode: "on", policy: "allow", rules: [] }],
	["off", { mode: "off" }],
	["disabled", { mode: "disabled" }],
	["none", undefined]
];

/**
 * Read a member of the data node through the api and by the module's own function.
 * @param {object} instance - The api to read through.
 * @param {string} key - The member's name.
 * @returns {Promise<[unknown, unknown]>} Both reads.
 */
async function reads(instance, key) {
	return [await instance.data.obj[key], await instance.data.own(key)];
}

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
			permissions: { mode: "on", policy: "allow", rules: [] }
		});
		await api.store;
		Object.defineProperty(api.store, "fixed", { value: 1, writable: false, configurable: true });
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

describe.each([
	{ mode: "eager", runtime: "live" },
	{ mode: "lazy", runtime: "live" }
])("a write a file's loading top level makes is refused (#2581) > $mode", ({ mode }) => {
	let api;

	afterEach(async () => {
		for (const key of [
			"LW_NODE",
			"LW_ROOT",
			"LW_KIND",
			"LW_R",
			"LW_HOSTFN",
			"LW_STARTED",
			"LW_GATE",
			"LW_INNER",
			"LW_MODE",
			"LW_NESTED",
			"LW_PINNED",
			"LW_PINNED_RUN"
		])
			delete globalThis[key];
		api = await shutdownTestApi(api);
	});

	/**
	 * Stand the write globals up for the loading top level, and add the boot folder whose file's top level makes
	 * the write.
	 * @param {string} kind - The write the loading top level makes (`WRITE_BODY`'s kinds).
	 * @returns {Promise<string[]>} What the top level recorded: the write's answer, or the error's code.
	 */
	async function bootWrite(kind) {
		await api.data.own("top");
		globalThis.LW_API = api;
		globalThis.LW_NODE = api.data.obj;
		globalThis.LW_ROOT = api;
		globalThis.LW_HOSTFN = () => Reflect.set(globalThis.LW_NODE, "store", 5);
		globalThis.LW_KIND = kind;
		globalThis.LW_R = [];
		await api.slothlet.api.add("boot", BOOT);
		await api.boot.z;
		return globalThis.LW_R;
	}

	it("a set at the loading top level is refused, and both reads are unchanged", { timeout: 60_000 }, async () => {
		api = await slothlet({ base: BASE, silent: true, mode, runtime: "live", permissions: { mode: "on", policy: "allow", rules: [] } });
		expect(await bootWrite("set")).toEqual(["LOOSE_SET_UNATTRIBUTED"]);
		expect(await reads(api, "store")).toEqual([undefined, undefined]);
	});

	it("a set of an object at the loading top level is refused, and both reads are unchanged", { timeout: 60_000 }, async () => {
		api = await slothlet({ base: BASE, silent: true, mode, runtime: "live", permissions: { mode: "on", policy: "allow", rules: [] } });
		expect(await bootWrite("object")).toEqual(["LOOSE_SET_UNATTRIBUTED"]);
		expect(await reads(api, "store")).toEqual([undefined, undefined]);
	});

	it("a defineProperty at the loading top level is refused, and both reads are unchanged", { timeout: 60_000 }, async () => {
		api = await slothlet({ base: BASE, silent: true, mode, runtime: "live", permissions: { mode: "on", policy: "allow", rules: [] } });
		expect(await bootWrite("define")).toEqual(["LOOSE_SET_UNATTRIBUTED"]);
		expect(await reads(api, "store")).toEqual([undefined, undefined]);
	});

	it("a delete at the loading top level is refused, and both reads are unchanged", { timeout: 60_000 }, async () => {
		api = await slothlet({ base: BASE, silent: true, mode, runtime: "live", permissions: { mode: "on", policy: "allow", rules: [] } });
		expect(await bootWrite("delete")).toEqual(["LOOSE_SET_UNATTRIBUTED"]);
		expect(await reads(api, "gone")).toEqual([1, 1]);
	});

	it("a write to a root member at the loading top level is refused", { timeout: 60_000 }, async () => {
		api = await slothlet({ base: BASE, silent: true, mode, runtime: "live", permissions: { mode: "on", policy: "allow", rules: [] } });
		expect(await bootWrite("root")).toEqual(["LOOSE_SET_UNATTRIBUTED"]);
		expect(await api.fresh).toBeUndefined();
	});

	it("a write through a host function the top level calls is refused, and both reads are unchanged", { timeout: 60_000 }, async () => {
		api = await slothlet({ base: BASE, silent: true, mode, runtime: "live", permissions: { mode: "on", policy: "allow", rules: [] } });
		expect(await bootWrite("hostfn")).toEqual(["LOOSE_SET_UNATTRIBUTED"]);
		expect(await reads(api, "store")).toEqual([undefined, undefined]);
	});

	it("a write after an await in the top level is refused, and both reads are unchanged", { timeout: 60_000 }, async () => {
		api = await slothlet({ base: BASE, silent: true, mode, runtime: "live", permissions: { mode: "on", policy: "allow", rules: [] } });
		expect(await bootWrite("afterawait")).toEqual(["LOOSE_SET_UNATTRIBUTED"]);
		expect(await reads(api, "store")).toEqual([undefined, undefined]);
	});

	it("after the refused write, a reload of the file's module keeps the file's values", { timeout: 60_000 }, async () => {
		api = await slothlet({ base: BASE, silent: true, mode, runtime: "live", permissions: { mode: "on", policy: "allow", rules: [] } });
		expect(await bootWrite("delete")).toEqual(["LOOSE_SET_UNATTRIBUTED"]);
		await api.slothlet.api.reload("data");
		expect(await reads(api, "gone")).toEqual([1, 1]);
		expect(await reads(api, "store")).toEqual([undefined, undefined]);
	});

	it("a subfolder file that loads after the add is done has its write refused too", { timeout: 60_000 }, async () => {
		api = await slothlet({ base: BASE, silent: true, mode, runtime: "live", permissions: { mode: "on", policy: "allow", rules: [] } });
		await api.data.own("top");
		globalThis.LW_NODE = api.data.obj;
		globalThis.LW_ROOT = api;
		globalThis.LW_KIND = "set";
		globalThis.LW_R = [];
		await api.slothlet.api.add("boot-later", BOOT_LATER);
		await api["boot-later"].sub.job.z;
		expect(globalThis.LW_R).toEqual(["LOOSE_SET_UNATTRIBUTED"]);
		expect(await reads(api, "store")).toEqual([undefined, undefined]);
	});

	it("a write the host makes while an add waits is allowed", { timeout: 60_000 }, async () => {
		api = await slothlet({ base: BASE, silent: true, mode, runtime: "live", permissions: { mode: "on", policy: "allow", rules: [] } });
		await api.data.own("top");
		globalThis.LW_NODE = api.data.obj;
		globalThis.LW_ROOT = api;
		globalThis.LW_KIND = "wait";
		let openGate;
		const started = new Promise((resolve) => {
			globalThis.LW_STARTED = resolve;
		});
		globalThis.LW_GATE = new Promise((resolve) => {
			openGate = resolve;
		});
		const adding = api.slothlet.api.add("boot", BOOT);
		await Promise.race([
			started,
			new Promise((_, reject) => setTimeout(() => reject(new Error("the added module never reached its top level")), 15_000))
		]);
		api.data.obj.top = 9;
		api.data.obj.nu = { a: 1 };
		api.hostroot = 1;
		delete api.data.obj.gone;
		openGate();
		await adding;
		await api.boot.z;
		expect(await reads(api, "top")).toEqual([9, 9]);
		expect(await reads(api, "nu")).toEqual([{ a: 1 }, { a: 1 }]);
		expect(await api.hostroot).toBe(1);
		expect(await reads(api, "gone")).toEqual([undefined, undefined]);
	});

	it("an instance a loading file starts may be written by that file", { timeout: 60_000 }, async () => {
		globalThis.LW_INNER = INNER;
		globalThis.LW_MODE = mode;
		api = await slothlet({ base: APP, silent: true, mode, runtime: "live" });
		await api.main.ok;
		expect(globalThis.LW_NESTED).toEqual([7, 7, 1]);
	});

	// The event and hook routes are live only: on the async runtime the loading top level's own emit is refused
	// (a module may not call the event API) on a first and a full load, so no write of the handler's is ever reached.
	it("a host handler pinned with pin.caller writes when the loading top level emits the event", { timeout: 60_000 }, async () => {
		api = await slothlet({ base: BASE, silent: true, mode, runtime: "live", permissions: { mode: "on", policy: "allow", rules: [] } });
		expect(await bootPin(api, "pinned", "event")).toEqual(["wrote"]);
		expect(await reads(api, "store")).toEqual([5, 5]);
	});

	it("a host handler pinned with pin.caller writes when a hook runs it for the loading top level", { timeout: 60_000 }, async () => {
		api = await slothlet({
			base: BASE,
			silent: true,
			mode,
			runtime: "live",
			hook: true,
			permissions: { mode: "on", policy: "allow", rules: [] }
		});
		expect(await bootPin(api, "pinned", "hook", true)).toEqual(["wrote"]);
		expect(await reads(api, "store")).toEqual([5, 5]);
	});

	it("the same handler unpinned is refused when the loading top level emits the event", { timeout: 60_000 }, async () => {
		api = await slothlet({ base: BASE, silent: true, mode, runtime: "live", permissions: { mode: "on", policy: "allow", rules: [] } });
		expect(await bootPin(api, "plain", "event")).toEqual(["LOOSE_SET_UNATTRIBUTED"]);
		expect(await reads(api, "store")).toEqual([undefined, undefined]);
	});

	it("the same handler unpinned is refused when a hook runs it for the loading top level", { timeout: 60_000 }, async () => {
		api = await slothlet({
			base: BASE,
			silent: true,
			mode,
			runtime: "live",
			hook: true,
			permissions: { mode: "on", policy: "allow", rules: [] }
		});
		expect(await bootPin(api, "plain", "hook", true)).toEqual(["LOOSE_SET_UNATTRIBUTED"]);
		expect(await reads(api, "store")).toEqual([undefined, undefined]);
	});

	it(
		"a function the host pinned with pin is unpinned, and its write at the loading top level is refused",
		{ timeout: 60_000 },
		async () => {
			api = await slothlet({ base: BASE, silent: true, mode, runtime: "live", permissions: { mode: "on", policy: "allow", rules: [] } });
			expect(await bootPin(api, "pinfn", "event")).toEqual(["LOOSE_SET_UNATTRIBUTED"]);
			expect(await reads(api, "store")).toEqual([undefined, undefined]);
		}
	);

	it("the file's own pin at its top level is refused, and its write is refused then and later", { timeout: 60_000 }, async () => {
		api = await slothlet({ base: BASE, silent: true, mode, runtime: "live", permissions: { mode: "on", policy: "allow", rules: [] } });
		expect(await bootWrite("filepin")).toEqual(["pin:PERMISSION_DENIED", "LOOSE_SET_UNATTRIBUTED"]);
		let lateError = null;
		try {
			api.boot.lateRun();
		} catch (error) {
			lateError = error;
		}
		expect(lateError?.code, "the file's leaf write is refused later too").toBe("LOOSE_SET_NOT_OWNED");
		expect(await reads(api, "store")).toEqual([undefined, undefined]);
	});
});

/**
 * Register the host's write handler the way `how` makes it, and add the boot folder whose file's top level
 * sets it off the way `route` does; the handler records its own outcome.
 * @param {object} instance - The api to register on.
 * @param {"pinned"|"plain"|"pinfn"} how - How the host's handler is made (`pin.caller`, plain, or `pin`).
 * @param {"event"|"hook"|"direct"} route - What sets the handler off at the loading top level.
 * @param {boolean} [offHook] - Take a hook handler off before the reads, so the read-back sets nothing off.
 * @returns {Promise<string[]>} What the top level recorded.
 */
async function bootPin(instance, how, route, offHook = false) {
	await instance.data.own("top");
	globalThis.LW_API = instance;
	globalThis.LW_NODE = instance.data.obj;
	const write = () => {
		try {
			Reflect.set(instance.data.obj, "store", 5);
			globalThis.LW_R.push("wrote");
		} catch (error) {
			globalThis.LW_R.push(error.code ?? error.name);
		}
	};
	const handler = how === "pinned" ? instance.slothlet.pin.caller(write) : how === "pinfn" ? instance.slothlet.pin(write) : write;
	let hookId = null;
	if (route === "event") instance.slothlet.event.on("ping", handler);
	if (route === "hook") hookId = instance.slothlet.hook.on("data.own:before", handler);
	if (route === "direct") globalThis.LW_PINNED = handler;
	globalThis.LW_KIND = route === "direct" ? "pinned" : route;
	globalThis.LW_R = [];
	await instance.slothlet.api.add("boot", BOOT);
	await instance.boot.z;
	if (route === "hook" && offHook) instance.slothlet.hook.off(hookId);
	return globalThis.LW_R;
}

describe.each(CONFIGS)(
	"a function the host pinned writes when the loading top level calls it (#1408) > $mode / $runtime",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			for (const key of ["LW_API", "LW_NODE", "LW_KIND", "LW_R", "LW_PINNED", "LW_PINNED_RUN"]) delete globalThis[key];
			api = await shutdownTestApi(api);
		});

		it("a host handler pinned with pin.caller writes when the loading top level calls it", { timeout: 60_000 }, async () => {
			api = await slothlet({ base: BASE, silent: true, mode, runtime, permissions: { mode: "on", policy: "allow", rules: [] } });
			expect(await bootPin(api, "pinned", "direct")).toEqual(["wrote"]);
			expect(await reads(api, "store")).toEqual([5, 5]);
		});
	}
);

describe.each(CONFIGS)("the host's pinned callback pins from a loading top level (#1408) > $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		for (const key of ["LW_API", "LW_NODE", "LW_KIND", "LW_R", "LW_PINNED", "LW_PINNED_RUN"]) delete globalThis[key];
		api = await shutdownTestApi(api);
	});

	it.each(PERMS)("a pin, pin.caller, pin.as and bind it makes work with permissions %s", { timeout: 60_000 }, async (name, permissions) => {
		api = await slothlet(
			permissions === undefined ? { base: BASE, silent: true, mode, runtime } : { base: BASE, silent: true, mode, runtime, permissions }
		);
		await api.data.own("top");
		globalThis.LW_API = api;
		globalThis.LW_NODE = api.data.obj;
		globalThis.LW_PINNED_RUN = api.slothlet.pin.caller(() => {
			for (const [utility, make] of [
				["pin", () => api.slothlet.pin(() => 1)],
				["pin.caller", () => api.slothlet.pin.caller(() => 1)],
				["pin.as", () => api.slothlet.pin.as("data")(() => 1)],
				["bind", () => api.slothlet.bind(() => 1)]
			]) {
				try {
					const made = make();
					globalThis.LW_R.push(utility + ":" + (typeof made === "function" ? "fn" : "no"));
				} catch (error) {
					globalThis.LW_R.push(utility + ":" + (error.code ?? error.name));
				}
			}
		});
		globalThis.LW_KIND = "hostpin";
		globalThis.LW_R = [];
		await api.slothlet.api.add("boot", BOOT);
		await api.boot.z;
		expect(globalThis.LW_R).toEqual(["pin:fn", "pin.caller:fn", "pin.as:fn", "bind:fn"]);
	});
});

describe.each(CONFIGS)(
	"a file's own code through the host's pinned callback is refused (#1408) > $mode / $runtime",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			for (const key of ["LW_API", "LW_NODE", "LW_KIND", "LW_R", "LW_PINNED", "LW_PINNED_RUN"]) delete globalThis[key];
			api = await shutdownTestApi(api);
		});

		/**
		 * Stand the globals up, hand the host's pinned callback its runner, and add the boot folder whose top level
		 * runs the kind.
		 * @param {string} kind - What the top level makes (`WRITE_BODY`'s kinds).
		 * @returns {Promise<string[]>} What the top level recorded.
		 */
		async function bootThroughPinned(kind) {
			await api.data.own("top");
			globalThis.LW_API = api;
			globalThis.LW_NODE = api.data.obj;
			globalThis.LW_PINNED_RUN = api.slothlet.pin.caller((fn) => fn());
			globalThis.LW_KIND = kind;
			globalThis.LW_R = [];
			await api.slothlet.api.add("boot", BOOT);
			await api.boot.z;
			return globalThis.LW_R;
		}

		// The write refusal is the write machinery's, which only permissions "on" runs: with the system off,
		// disabled or unconfigured the write lands.
		it("its write through it is refused with permissions on", { timeout: 60_000 }, async () => {
			api = await slothlet({ base: BASE, silent: true, mode, runtime, permissions: { mode: "on", policy: "allow", rules: [] } });
			expect(await bootThroughPinned("filefn")).toEqual(["LOOSE_SET_UNATTRIBUTED"]);
			expect(await reads(api, "store")).toEqual([undefined, undefined]);
		});

		it.each(PERMS)("its pin.as through it answers with permissions %s", { timeout: 60_000 }, async (name, permissions) => {
			api = await slothlet(
				permissions === undefined ? { base: BASE, silent: true, mode, runtime } : { base: BASE, silent: true, mode, runtime, permissions }
			);
			expect(await bootThroughPinned("filepinas")).toEqual(permissions?.mode === "disabled" ? ["fn"] : ["PERMISSION_DENIED"]);
		});
	}
);

describe.each(CONFIGS)(
	"pins with permissions disabled at a loading top level are allowed, except on an async first load (#1408) > $mode / $runtime",
	({ mode, runtime }) => {
		let api;

		afterEach(async () => {
			for (const key of ["LW_API", "LW_NODE", "LW_KIND", "LW_R", "LW_PINNED", "LW_PINNED_RUN"]) delete globalThis[key];
			api = await shutdownTestApi(api);
		});

		/**
		 * Add the boot folder whose file's top level makes the disabled pins, on the first load or on a reload.
		 * @param {"first"|"reload"} load - Which load's answers to record.
		 * @returns {Promise<string[]>} What the top level recorded.
		 */
		async function bootDisabledPins(load) {
			await api.data.own("top");
			globalThis.LW_API = api;
			globalThis.LW_NODE = api.data.obj;
			globalThis.LW_KIND = "disabledpins";
			globalThis.LW_R = [];
			await api.slothlet.api.add("boot", BOOT);
			await api.boot.z;
			if (load === "reload") {
				globalThis.LW_R = [];
				await api.slothlet.api.reload("boot");
				await api.boot.z;
			}
			return globalThis.LW_R;
		}

		it.each([["first"], ["reload"]])("the three of them answer on a %s load", { timeout: 60_000 }, async (load) => {
			api = await slothlet({ base: BASE, silent: true, mode, runtime, permissions: { mode: "disabled" } });
			const expected =
				runtime === "async" && load === "first"
					? ["pin:PERMISSION_DENIED", "pin.caller:PERMISSION_DENIED", "bind:PERMISSION_DENIED"]
					: ["pin:fn", "pin.caller:fn", "bind:fn"];
			expect(await bootDisabledPins(load)).toEqual(expected);
		});
	}
);

describe.each(CONFIGS)("a pin a file's top level makes is refused (#1408) > $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		for (const key of ["LW_API", "LW_NODE", "LW_ROOT", "LW_KIND", "LW_R", "LW_HOSTFN"]) delete globalThis[key];
		api = await shutdownTestApi(api);
	});

	/**
	 * Add the boot folder whose file's top level makes the pin the kind names.
	 * @param {string} kind - The pin the top level makes (`WRITE_BODY`'s kinds).
	 * @returns {Promise<string[]>} What the top level recorded.
	 */
	async function bootPinCall(kind) {
		await api.data.own("top");
		globalThis.LW_API = api;
		globalThis.LW_NODE = api.data.obj;
		globalThis.LW_KIND = kind;
		globalThis.LW_R = [];
		await api.slothlet.api.add("boot", BOOT);
		await api.boot.z;
		return globalThis.LW_R;
	}

	it.each([
		["pin", "pin"],
		["pin.caller", "pincaller"],
		["pin.as", "pinas"],
		["bind", "pinbind"]
	])("%s at the loading top level is refused", { timeout: 60_000 }, async (name, kind) => {
		api = await slothlet({ base: BASE, silent: true, mode, runtime, permissions: { mode: "on", policy: "allow", rules: [] } });
		expect(await bootPinCall(kind)).toEqual(["PERMISSION_DENIED"]);
	});
});

describe.each(CONFIGS)("async host work around a loading top level (#1408) > $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		for (const key of [
			"LW_API",
			"LW_NODE",
			"LW_KIND",
			"LW_SHAPE",
			"LW_R",
			"LW_GATE",
			"LW_OPEN",
			"LW_READY",
			"LW_HOSTJOB",
			"LW_HOSTFN",
			"LW_PINNED_RUN"
		])
			delete globalThis[key];
		api = await shutdownTestApi(api);
	});

	/** The write and the four pins the host's own code makes, each recorded under its name. */
	function hostWritesAndPins() {
		try {
			Reflect.set(globalThis.LW_NODE, "store", 5);
			globalThis.LW_R.push("wrote");
		} catch (error) {
			globalThis.LW_R.push(error.code ?? error.name);
		}
		for (const [name, make] of [
			["pin", () => globalThis.LW_API.slothlet.pin(() => 1)],
			["pin.caller", () => globalThis.LW_API.slothlet.pin.caller(() => 1)],
			["pin.as", () => globalThis.LW_API.slothlet.pin.as("data")(() => 1)],
			["bind", () => globalThis.LW_API.slothlet.bind(() => 1)]
		]) {
			try {
				const made = make();
				globalThis.LW_R.push(name + ":" + (typeof made === "function" ? "fn" : "no"));
			} catch (error) {
				globalThis.LW_R.push(name + ":" + (error.code ?? error.name));
			}
		}
	}

	/**
	 * Stand the globals up, start the host's async work the way the kind waits for or calls it, and add the boot
	 * folder whose file's top level drives it.
	 * @param {string} kind - What the top level waits for or calls (`WRITE_BODY`'s kinds).
	 * @returns {Promise<string[]>} What the host's code and the top level recorded.
	 */
	async function bootHostJob(kind) {
		await api.data.own("top");
		globalThis.LW_API = api;
		globalThis.LW_NODE = api.data.obj;
		globalThis.LW_KIND = kind;
		globalThis.LW_R = [];
		if (kind === "hostjob") {
			globalThis.LW_GATE = new Promise((resolve) => {
				globalThis.LW_OPEN = resolve;
			});
			globalThis.LW_HOSTJOB = async () => {
				await globalThis.LW_GATE;
				hostWritesAndPins();
			};
			globalThis.LW_READY = globalThis.LW_HOSTJOB();
		} else if (kind === "hostcalled") {
			globalThis.LW_HOSTFN = async () => {
				await null;
				hostWritesAndPins();
			};
		} else {
			globalThis.LW_PINNED_RUN = api.slothlet.pin.caller(async () => {
				await null;
				hostWritesAndPins();
			});
		}
		await api.slothlet.api.add("boot", BOOT);
		await api.boot.z;
		return globalThis.LW_R;
	}

	/** What the host's own work answers with the refusal machinery asking: it writes and it pins. */
	const AS_HOST = ["wrote", "pin:fn", "pin.caller:fn", "pin.as:fn", "bind:fn"];

	it.each(PERMS)(
		"the host's own async work the file waits for directly writes and pins with permissions %s",
		{ timeout: 60_000 },
		async (name, permissions) => {
			api = await slothlet(
				permissions === undefined ? { base: BASE, silent: true, mode, runtime } : { base: BASE, silent: true, mode, runtime, permissions }
			);
			globalThis.LW_SHAPE = "direct";
			expect(await bootHostJob("hostjob")).toEqual(AS_HOST);
			expect(await reads(api, "store")).toEqual([5, 5]);
		}
	);

	it.each(PERMS)(
		"the host's own async work the file waits for through Promise.all writes and pins with permissions %s",
		{ timeout: 60_000 },
		async (name, permissions) => {
			api = await slothlet(
				permissions === undefined ? { base: BASE, silent: true, mode, runtime } : { base: BASE, silent: true, mode, runtime, permissions }
			);
			globalThis.LW_SHAPE = "all";
			expect(await bootHostJob("hostjob")).toEqual(AS_HOST);
			expect(await reads(api, "store")).toEqual([5, 5]);
		}
	);

	it.each(PERMS)(
		"the host's own async work the file waits for inside its own async function writes and pins with permissions %s",
		{ timeout: 60_000 },
		async (name, permissions) => {
			api = await slothlet(
				permissions === undefined ? { base: BASE, silent: true, mode, runtime } : { base: BASE, silent: true, mode, runtime, permissions }
			);
			globalThis.LW_SHAPE = "ownfn";
			expect(await bootHostJob("hostjob")).toEqual(AS_HOST);
			expect(await reads(api, "store")).toEqual([5, 5]);
		}
	);

	it.each(PERMS)(
		"the host's pinned async callback writes and pins after its own await with permissions %s",
		{ timeout: 60_000 },
		async (name, permissions) => {
			api = await slothlet(
				permissions === undefined ? { base: BASE, silent: true, mode, runtime } : { base: BASE, silent: true, mode, runtime, permissions }
			);
			expect(await bootHostJob("pinnedasync")).toEqual(AS_HOST);
			expect(await reads(api, "store")).toEqual([5, 5]);
		}
	);

	it.each(PERMS)(
		"a host function it calls, not pinned, writes and pins after its first await with permissions %s",
		{ timeout: 60_000 },
		async (name, permissions) => {
			api = await slothlet(
				permissions === undefined ? { base: BASE, silent: true, mode, runtime } : { base: BASE, silent: true, mode, runtime, permissions }
			);
			// On the live runtime the function's own synchronous frame is the nearest one after its await, so it
			// answers as the host; the async runtime holds the flow the loading top level started, so the write
			// is unattributed and a pin at the window is refused whatever the mode answers.
			const answers =
				runtime === "async"
					? [
							name === "on" ? "LOOSE_SET_UNATTRIBUTED" : "wrote",
							"pin:PERMISSION_DENIED",
							"pin.caller:PERMISSION_DENIED",
							"pin.as:PERMISSION_DENIED",
							"bind:PERMISSION_DENIED"
						]
					: AS_HOST;
			expect(await bootHostJob("hostcalled")).toEqual(answers);
			expect(await reads(api, "store")).toEqual(runtime === "async" && name === "on" ? [undefined, undefined] : [5, 5]);
		}
	);

	it.each(PERMS)(
		"the file's own code after its own await stays refused with permissions %s",
		{ timeout: 60_000 },
		async (name, permissions) => {
			api = await slothlet(
				permissions === undefined ? { base: BASE, silent: true, mode, runtime } : { base: BASE, silent: true, mode, runtime, permissions }
			);
			// The write machinery runs with permissions "on" only, and on the async runtime's first load a pin
			// is refused whatever the mode answers (the disabled rows above).
			const answers =
				name === "on"
					? [
							"LOOSE_SET_UNATTRIBUTED",
							"pin:PERMISSION_DENIED",
							"pin.caller:PERMISSION_DENIED",
							"pin.as:PERMISSION_DENIED",
							"bind:PERMISSION_DENIED"
						]
					: name === "disabled"
						? runtime === "async"
							? ["true", "pin:PERMISSION_DENIED", "pin.caller:PERMISSION_DENIED", "pin.as:PERMISSION_DENIED", "bind:PERMISSION_DENIED"]
							: ["true", "pin:fn", "pin.caller:fn", "pin.as:fn", "bind:fn"]
						: ["true", "pin:PERMISSION_DENIED", "pin.caller:PERMISSION_DENIED", "pin.as:PERMISSION_DENIED", "bind:PERMISSION_DENIED"];
			expect(await bootHostJob("afterawaitpins")).toEqual(answers);
			expect(await reads(api, "store")).toEqual(name === "disabled" || name === "off" || name === "none" ? [5, 5] : [undefined, undefined]);
		}
	);
});

describe.each(CONFIGS)("what a loading top level's own code and its helpers answer (#1408) > $mode / $runtime", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		for (const key of ["LW_API", "LW_NODE", "LW_ROOT", "LW_KIND", "LW_R"]) delete globalThis[key];
		api = await shutdownTestApi(api);
	});

	/**
	 * Stand the write globals up and add the boot folder whose file's top level runs the kind, under
	 * permissions on with the rules given.
	 * @param {string} kind - What the top level runs (`WRITE_BODY`'s kinds).
	 * @returns {Promise<string[]>} What the top level and the code it ran recorded.
	 */
	async function bootKind(kind) {
		await api.data.own("top");
		globalThis.LW_API = api;
		globalThis.LW_NODE = api.data.obj;
		globalThis.LW_ROOT = api;
		globalThis.LW_KIND = kind;
		globalThis.LW_R = [];
		await api.slothlet.api.add("boot", BOOT);
		await api.boot.z;
		return globalThis.LW_R;
	}

	it("the file's own code in its own async function is refused after its await", { timeout: 60_000 }, async () => {
		api = await slothlet({ base: BASE, silent: true, mode, runtime, permissions: { mode: "on", policy: "allow", rules: [] } });
		expect(await bootKind("ownasyncfn")).toEqual(["LOOSE_SET_UNATTRIBUTED", "pin:PERMISSION_DENIED", "bind:PERMISSION_DENIED"]);
		expect(await reads(api, "store")).toEqual([undefined, undefined]);
	});

	it("an unmounted helper the top level calls without an await is refused", { timeout: 60_000 }, async () => {
		api = await slothlet({ base: BASE, silent: true, mode, runtime, permissions: { mode: "on", policy: "allow", rules: [] } });
		expect(await bootKind("helpersync")).toEqual(["set:LOOSE_SET_UNATTRIBUTED", "pin:PERMISSION_DENIED", "bind:PERMISSION_DENIED"]);
		expect(await reads(api, "store")).toEqual([undefined, undefined]);
	});

	it("an unmounted helper that runs the file's callback after its own await is refused", { timeout: 60_000 }, async () => {
		api = await slothlet({ base: BASE, silent: true, mode, runtime, permissions: { mode: "on", policy: "allow", rules: [] } });
		expect(await bootKind("helpercb")).toEqual(["LOOSE_SET_UNATTRIBUTED", "pin:PERMISSION_DENIED", "bind:PERMISSION_DENIED"]);
		expect(await reads(api, "store")).toEqual([undefined, undefined]);
	});

	it.skipIf(runtime !== "async")("an unmounted helper that writes after its own await is refused", { timeout: 60_000 }, async () => {
		api = await slothlet({ base: BASE, silent: true, mode, runtime, permissions: { mode: "on", policy: "allow", rules: [] } });
		expect(await bootKind("helperown")).toEqual(["set:LOOSE_SET_UNATTRIBUTED", "pin:PERMISSION_DENIED", "bind:PERMISSION_DENIED"]);
		expect(await reads(api, "store")).toEqual([undefined, undefined]);
	});

	it.skipIf(runtime !== "live")("a mounted module's function that writes after its own await lands", { timeout: 60_000 }, async () => {
		api = await slothlet({ base: BASE, silent: true, mode, runtime, permissions: { mode: "on", policy: "allow", rules: [] } });
		await api.tools.fill;
		expect(await bootKind("mounted")).toEqual(["set:true"]);
		expect(await reads(api, "store")).toEqual([5, 5]);
	});

	it.skipIf(runtime !== "live")(
		"a mounted module's function that writes after its own await is refused by a deny on that module",
		{ timeout: 60_000 },
		async () => {
			api = await slothlet({
				base: BASE,
				silent: true,
				mode,
				runtime,
				permissions: { mode: "on", policy: "allow", rules: [{ caller: "tools.**", target: "data.**:write", effect: "deny" }] }
			});
			await api.tools.fill;
			expect(await bootKind("mounted")).toEqual(["set:PERMISSION_DENIED"]);
			expect(await reads(api, "store")).toEqual([undefined, undefined]);
		}
	);
});
