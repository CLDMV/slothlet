/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/api-manager/restart.test.vitest.mjs
 *	@Date: 2026-09-28T00:00:00-07:00 (1790578800)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-11T09:40:00-08:00 (1797010800)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview `api.slothlet.restart()` (#504) — a clean-slate rebuild from the original config,
 * swapped in behind the same `api` reference.
 *
 * @description
 * Contrast with reload(): a restart drops every runtime change (runtime-assigned values, `add()` /
 * `remove()` history, runtime hooks, permission rules, event and lifecycle subscriptions) and every
 * module's module-scope state, while the api reference and held child references keep working —
 * re-pointed at the node at the same path in the new instance. Lifecycle order is
 * `restart` → `shutdown` → `init` → `restarted`. A member read through a held reference answers as the
 * member does — undefined when the node does not hold it (#1308); the RESTART_REFERENCE_UNRESOLVED error
 * stays reserved for a reference whose path no longer exists.
 */

import path from "node:path";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { describe, it, expect, afterEach, beforeEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { resolveWrapper } from "#handlers/unified-wrapper";
import { getMatrixConfigs, TEST_DIRS } from "../../setup/vitest-helper.mjs";
import { shutdownTestApi } from "../../setup/test-teardown.mjs";

/**
 * Every instance id the process-wide context managers hold a store for: `diag.inspect()` describes one instance only
 * (#837), so the registry is read on the managers themselves.
 * @returns {Promise<string[]>} The ids.
 */
async function contextRegistryIds() {
	const { asyncContextManager, liveContextManager } = await import("#factories/context");
	return [...asyncContextManager.instances.keys(), ...liveContextManager.instances.keys()];
}

const BASE = path.join(path.dirname(TEST_DIRS.API_TEST), "api_test_restart");
const EXTRA = path.join(path.dirname(TEST_DIRS.API_TEST), "api_test_restart_extra");

/**
 * Tracker routine config: runs `tracker.shutdown` on every teardown, so a test can see which import
 * generation of the fixture was shut down.
 * @type {object}
 */
const TRACKER_ROUTINES = { routines: { auto: true, entries: [{ name: "^tracker.shutdown", mode: "shutdown" }] } };

/**
 * Read the fixture's shared module-state record.
 * @returns {{imports: number, shutdowns: number[]}} The record.
 */
function fixtureState() {
	return globalThis.__slothletRestartFixture;
}

/**
 * Run a call that may throw synchronously (eager) or reject (lazy) as a promise either way.
 * @param {Function} fn - The call.
 * @returns {Promise<unknown>} Its settled result.
 */
function settle(fn) {
	return Promise.resolve().then(fn);
}

describe.each(getMatrixConfigs({}))("api.slothlet.restart() (#504) > $name", ({ config }) => {
	let api;
	let other;

	beforeEach(() => {
		globalThis.__slothletRestartFixture = { imports: 0, shutdowns: [] };
	});

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown();
		if (other?.shutdown) await other.shutdown();
		api = null;
		other = null;
	});

	/**
	 * Boot the fixture api for the current matrix config.
	 * @param {object} [overrides] - Extra config.
	 * @returns {Promise<object>} The api.
	 */
	async function create(overrides = {}) {
		api = await slothlet({ ...config, base: BASE, silent: true, ...overrides });
		return api;
	}

	it("drops a runtime-assigned value that reload() keeps, and re-runs the module's top level (issue example)", async () => {
		await create();
		const firstGeneration = api.conn.generation;

		api.conn.handlers = { onSend: "x" };
		await api.slothlet.api.reload();
		// reload() re-imports conn.mjs but re-applies the runtime assignment on top of the new emitter.
		expect(api.conn.generation).toBeGreaterThan(firstGeneration);
		expect(api.conn.handlers).toEqual({ onSend: "x" });

		const beforeRestart = api.conn.generation;
		await api.slothlet.restart();
		expect(api.conn.handlers).toBeUndefined();
		expect(api.conn.generation).toBeGreaterThan(beforeRestart);
		expect(typeof api.conn.on).toBe("function");
	});

	it("keeps the api reference and returns it", async () => {
		await create();
		const ref = api;
		const returned = await api.slothlet.restart();
		expect(returned).toBe(ref);
		expect(api).toBe(ref);
		expect(await api.secret.open()).toBe("open");
	});

	it("starts module-scope state fresh", async () => {
		await create();
		await api.counter.increment();
		await api.counter.increment();
		expect(await api.counter.current()).toBe(2);
		await api.slothlet.restart();
		expect(await api.counter.current()).toBe(0);
		expect(await api.counter.increment()).toBe(1);
	});

	it("rebuilds under a new instance ID and `self` inside leaves resolves to the new instance", async () => {
		await create();
		const oldID = api.slothlet.instance.id;
		expect(await api.probe.instanceID()).toBe(oldID);
		await api.slothlet.restart();
		const newID = api.slothlet.instance.id;
		expect(newID).not.toBe(oldID);
		expect(await api.probe.instanceID()).toBe(newID);
		expect(await api.probe.connGeneration()).toBe(api.conn.generation);
	});

	it("does not replay runtime add() / remove() history (reload does)", async () => {
		await create();
		await api.slothlet.api.add("plugin", EXTRA, { id: "restart-plugin" });
		await api.slothlet.api.remove("secret");
		expect(await api.plugin.ping()).toBe("plugin");
		expect(api.secret).toBeUndefined();

		await api.slothlet.reload();
		expect(await api.plugin.ping()).toBe("plugin");
		expect(api.secret).toBeUndefined();

		await api.slothlet.restart();
		expect(api.plugin).toBeUndefined();
		expect(await api.secret.blocked()).toBe("blocked");
	});

	it("re-points a held child reference to the new instance's node at the same path", async () => {
		await create();
		const conn = api.conn;
		const increment = api.counter.increment;
		await increment();
		await increment();
		const firstGeneration = conn.generation;

		await api.slothlet.restart();
		expect(conn.generation).toBe(api.conn.generation);
		expect(conn.generation).toBeGreaterThan(firstGeneration);
		// The held leaf now calls the fresh module (count restarts from zero).
		expect(await increment()).toBe(1);
		expect(await api.counter.current()).toBe(1);
		// Writes through the held reference land on the new instance.
		conn.handlers = { live: true };
		expect(api.conn.handlers).toEqual({ live: true });
	});

	it("follows a held reference across two restarts", async () => {
		await create();
		const conn = api.conn;
		const g1 = conn.generation;
		await api.slothlet.restart();
		const g2 = conn.generation;
		await api.slothlet.restart();
		const g3 = conn.generation;
		expect(g2).toBeGreaterThan(g1);
		expect(g3).toBeGreaterThan(g2);
		expect(g3).toBe(api.conn.generation);
		expect(await api.counter.increment()).toBe(1);
	});

	it("throws RESTART_REFERENCE_UNRESOLVED when a held reference's path no longer exists", async () => {
		await create();
		await api.slothlet.api.add("plugin", EXTRA, { id: "restart-plugin" });
		const plugin = api.plugin;
		expect(await plugin.ping()).toBe("plugin");

		await api.slothlet.restart();
		expect(api.plugin).toBeUndefined();
		let caught = null;
		try {
			await plugin.ping();
		} catch (error) {
			caught = error;
		}
		expect(caught?.code).toBe("RESTART_REFERENCE_UNRESOLVED");
		expect(caught?.message).toContain("plugin");
	});

	it("drops runtime permission rules while config-declared rules apply", async () => {
		await create({
			permissions: { policy: "allow", rules: [{ caller: "probe.**", target: "secret.blocked", effect: "deny" }] }
		});
		api.slothlet.permissions.rules.add({ caller: "probe.**", target: "secret.open", effect: "deny" });
		await expect(settle(() => api.probe.callBlocked())).rejects.toThrow("PERMISSION_DENIED");
		await expect(settle(() => api.probe.callOpen())).rejects.toThrow("PERMISSION_DENIED");

		await api.slothlet.restart();
		await expect(settle(() => api.probe.callBlocked())).rejects.toThrow("PERMISSION_DENIED");
		expect(await api.probe.callOpen()).toBe("open");
	});

	it("drops runtime hooks", async () => {
		await create({ hook: { enabled: true } });
		const fired = [];
		api.slothlet.hook.on("counter.increment:before", () => {
			fired.push("before");
		});
		await api.counter.increment();
		expect(fired).toEqual(["before"]);

		await api.slothlet.restart();
		await api.counter.increment();
		expect(fired).toEqual(["before"]);
	});

	it("drops runtime event subscriptions", async () => {
		await create();
		const received = [];
		api.slothlet.event.on("restart.test", (payload) => received.push(payload));
		await api.slothlet.event.emit("restart.test", 1);
		expect(received).toEqual([1]);

		await api.slothlet.restart();
		await api.slothlet.event.emit("restart.test", 2);
		expect(received).toEqual([1]);
	});

	it("emits restart → shutdown → init → restarted; runtime subscribers only see the old instance's events", async () => {
		const configEvents = [];
		/**
		 * Record a config-declared lifecycle event.
		 * @param {string} name - Event name.
		 * @returns {Function} Handler.
		 */
		const record = (name) => (data) => configEvents.push({ name, data });
		await create({
			lifecycle: { restart: record("restart"), shutdown: record("shutdown"), init: record("init"), restarted: record("restarted") }
		});
		const oldID = api.slothlet.instance.id;
		expect(configEvents.map((e) => e.name)).toEqual(["init"]);
		expect(configEvents[0].data).toMatchObject({ instance: oldID, restart: false });

		const runtimeEvents = [];
		for (const name of ["restart", "shutdown", "init", "restarted"]) {
			api.slothlet.lifecycle.on(name, () => runtimeEvents.push(name));
		}

		configEvents.length = 0;
		await api.slothlet.restart();
		const newID = api.slothlet.instance.id;
		expect(configEvents.map((e) => e.name)).toEqual(["restart", "shutdown", "init", "restarted"]);
		expect(configEvents[0].data).toEqual({ instance: oldID });
		expect(configEvents[1].data).toEqual({ instance: oldID, restart: true });
		expect(configEvents[2].data).toEqual({ instance: newID, restart: true });
		expect(configEvents[3].data).toEqual({ instance: newID, previous: oldID });
		expect(runtimeEvents).toEqual(["restart", "shutdown"]);

		// The runtime subscriber went with the old instance.
		await api.slothlet.shutdown();
		expect(runtimeEvents).toEqual(["restart", "shutdown"]);
		expect(configEvents.at(-1)).toEqual({ name: "shutdown", data: { instance: newID, restart: false } });
		api = null;
	});

	it("shuts the old instance down through the normal teardown path", async () => {
		await create(TRACKER_ROUTINES);
		const oldID = api.slothlet.instance.id;
		expect(fixtureState().shutdowns).toEqual([]);

		await api.slothlet.restart();
		const newID = api.slothlet.instance.id;
		// The old generation's shutdown routine ran exactly once.
		expect(fixtureState().shutdowns).toEqual([1]);
		// The old context store is gone; only the new instance's remains for this api.
		const ids = await contextRegistryIds();
		expect(ids).toContain(newID);
		expect(ids.some((id) => id === oldID || id.startsWith(`${oldID}__run_`))).toBe(false);

		await api.shutdown();
		expect(fixtureState().shutdowns).toEqual([1, 2]);
		api = null;
	});

	it("leaves other instances untouched", async () => {
		await create();
		other = await slothlet({ ...config, base: BASE, silent: true });
		await other.counter.increment();
		const otherConn = other.conn;
		const otherGeneration = other.conn.generation;
		const otherID = other.slothlet.instance.id;

		await api.slothlet.restart();
		expect(other.slothlet.instance.id).toBe(otherID);
		expect(await other.probe.instanceID()).toBe(otherID);
		expect(await other.counter.current()).toBe(1);
		expect(other.conn).toBe(otherConn);
		expect(other.conn.generation).toBe(otherGeneration);
		expect(await api.probe.instanceID()).toBe(api.slothlet.instance.id);
	});

	it("lets calls already in flight finish on the old implementation", async () => {
		await create();
		const startGeneration = api.conn.generation;
		const pending = api.probe.slow(150);
		await api.slothlet.restart();
		expect(await pending).toBe(startGeneration);
		expect(api.conn.generation).toBeGreaterThan(startGeneration);
	});

	it("coalesces concurrent restart() calls into one restart", async () => {
		const inits = [];
		await create({ lifecycle: { init: (data) => inits.push(data.instance) } });
		const [a, b] = await Promise.all([api.slothlet.restart(), api.slothlet.restart()]);
		expect(a).toBe(api);
		expect(b).toBe(api);
		expect(inits).toHaveLength(2);
		expect(inits[1]).toBe(api.slothlet.instance.id);
	});

	it("rebuilds from the config as passed at creation, not from later mutations of that object", async () => {
		const options = {
			...config,
			base: BASE,
			silent: true,
			permissions: { policy: "allow", rules: [{ caller: "probe.**", target: "secret.blocked", effect: "deny" }] }
		};
		api = await slothlet(options);
		options.base = EXTRA;
		options.permissions.rules.length = 0;
		options.permissions.rules.push({ caller: "probe.**", target: "secret.open", effect: "deny" });

		await api.slothlet.restart();
		expect(api.plugin).toBeUndefined();
		await expect(settle(() => api.probe.callBlocked())).rejects.toThrow("PERMISSION_DENIED");
		expect(await api.probe.callOpen()).toBe("open");
	});

	it("is refused when reload mutations are disabled", async () => {
		await create({ api: { mutations: { add: true, remove: true, reload: false } } });
		let caught = null;
		try {
			await api.slothlet.restart();
		} catch (error) {
			caught = error;
		}
		expect(caught?.code).toBe("API_MUTATION_DISABLED");
	});

	it("restarts a sealed instance into an unsealed one with only the original config's rules", async () => {
		await create({
			permissions: { policy: "allow", rules: [{ caller: "probe.**", target: "secret.blocked", effect: "deny" }] }
		});
		api.slothlet.permissions.rules.add({ caller: "probe.**", target: "secret.open", effect: "deny" });
		api.slothlet.permissions.control.seal();
		expect(api.slothlet.permissions.control.sealed).toBe(true);

		await api.slothlet.restart();
		expect(api.slothlet.permissions.control.sealed).toBe(false);
		await expect(settle(() => api.probe.callBlocked())).rejects.toThrow("PERMISSION_DENIED");
		expect(await api.probe.callOpen()).toBe("open");
		// Unsealed: the policy can be changed (and sealed) again.
		expect(() => api.slothlet.permissions.rules.add({ caller: "probe.**", target: "secret.open", effect: "deny" })).not.toThrow();
		api.slothlet.permissions.control.seal();
		expect(api.slothlet.permissions.control.sealed).toBe(true);
	});

	it("leaves restart() reachable from a module when there is no permissions config (built-ins inert)", async () => {
		await create();
		const before = api.slothlet.instance.id;
		await api.probe.restartInstance();
		expect(api.slothlet.instance.id).not.toBe(before);
		expect(await api.probe.instanceID()).toBe(api.slothlet.instance.id);
	});

	it("is host-only by default: a module calling restart() is denied (defaultPolicy allow)", async () => {
		await create({ permissions: { policy: "allow" } });
		const before = api.slothlet.instance.id;
		await expect(settle(() => api.probe.restartInstance())).rejects.toThrow("PERMISSION_DENIED");
		expect(api.slothlet.instance.id).toBe(before);
	});

	it("runs the user's root shutdown during the teardown, also when a permitted module triggered the restart", async () => {
		await create({ permissions: { policy: "allow", rules: [{ caller: "probe.**", target: "slothlet.restart", effect: "allow" }] } });
		const first = api.slothlet.instance.id;
		await api.slothlet.restart();
		expect(fixtureState().userShutdowns).toHaveLength(1);

		const second = api.slothlet.instance.id;
		expect(second).not.toBe(first);
		await api.probe.restartInstance();
		// The module-triggered teardown ran the user's shutdown too — it was not refused halfway.
		expect(fixtureState().userShutdowns).toHaveLength(2);
		expect(api.slothlet.instance.id).not.toBe(second);
		expect(await api.counter.increment()).toBe(1);
	});

	it("lets the host restart, and a host allow rule lets a trusted module restart", async () => {
		await create({ permissions: { policy: "allow", rules: [{ caller: "probe.**", target: "slothlet.restart", effect: "allow" }] } });
		const first = api.slothlet.instance.id;
		await api.slothlet.restart();
		const second = api.slothlet.instance.id;
		expect(second).not.toBe(first);

		await api.probe.restartInstance();
		expect(api.slothlet.instance.id).not.toBe(second);
		expect(await api.probe.instanceID()).toBe(api.slothlet.instance.id);
	});
});

describe.each(getMatrixConfigs({}))("api.slothlet.restart() (#504) > held references and teardown edges > $name", ({ config }) => {
	let api;

	beforeEach(() => {
		globalThis.__slothletRestartFixture = { imports: 0, shutdowns: [] };
	});

	afterEach(async () => {
		if (api?.shutdown) await api.shutdown().catch(() => {});
		api = null;
	});

	/**
	 * Boot the fixture api for the current matrix config.
	 * @param {object} [overrides] - Extra config.
	 * @returns {Promise<object>} The api.
	 */
	async function create(overrides = {}) {
		api = await slothlet({ ...config, base: BASE, silent: true, ...overrides });
		return api;
	}

	it("forwards reflection on a held reference to the new instance's node", async () => {
		await create();
		const conn = api.conn;
		await api.slothlet.restart();

		conn.handlers = { a: 1 };
		expect("handlers" in conn).toBe(true);
		expect(Object.keys(conn)).toEqual(Object.keys(api.conn));
		expect(Object.getOwnPropertyDescriptor(conn, "handlers")?.value).toEqual({ a: 1 });
		expect(Object.getOwnPropertyDescriptor(conn, "no-such-key")).toBeUndefined();
		expect(Object.getPrototypeOf(conn)).toBe(Object.getPrototypeOf(api.conn));
		expect(delete conn.handlers).toBe(true);
		expect(api.conn.handlers).toBeUndefined();
	});

	it("forwards a property definition on a held reference to the new instance's node", async () => {
		await create();
		const conn = api.conn;
		await api.slothlet.restart();

		Object.defineProperty(conn, "tag", { value: 2, writable: true, enumerable: true, configurable: true });
		expect(api.conn.tag).toBe(2);
		expect(conn.tag).toBe(2);
		// The live node still refuses a `then` member, through a held reference as well.
		expect(() => Object.defineProperty(conn, "then", { value: () => {}, configurable: true })).toThrow(/then/i);
	});

	it("leaves a held reference unchanged when the live node refuses a non-configurable definition", async () => {
		await create();
		const conn = api.conn;
		await api.slothlet.restart();

		const then = () => {};
		expect(() => Object.defineProperty(conn, "then", { value: then, configurable: false })).toThrow(/then/i);
		expect(Object.getOwnPropertyDescriptor(conn, "then")).toBeUndefined();
		expect(conn.then).toBeUndefined();
		expect(await conn).toBe(conn);
	});

	it("freezes a held reference without breaking its proxy invariants", async () => {
		await create();
		const conn = api.conn;
		await api.slothlet.restart();

		expect(() => Object.freeze(conn)).not.toThrow();
		expect(Object.isFrozen(conn)).toBe(true);
		expect(() => Reflect.ownKeys(conn)).not.toThrow();
		// A non-configurable definition the stale target cannot hold is refused, not thrown as an invariant error.
		expect(Reflect.defineProperty(conn, "fresh", { value: 1, configurable: false })).toBe(false);
	});

	it("a definition through a held reference with its attributes left out is non-configurable, as on the live node", async () => {
		await create();
		const conn = api.conn;
		await api.slothlet.restart();

		Object.defineProperty(conn, "fixed", { value: 1 });
		expect(Object.getOwnPropertyDescriptor(conn, "fixed")).toEqual({ value: 1, writable: false, enumerable: false, configurable: false });
		expect(Object.getOwnPropertyDescriptor(api.conn, "fixed")).toEqual({
			value: 1,
			writable: false,
			enumerable: false,
			configurable: false
		});
		expect(Reflect.deleteProperty(conn, "fixed")).toBe(false);
	});

	it("keeps a held function reference within its proxy invariants", async () => {
		await create();
		const increment = api.counter.increment;
		const counter = api.counter;
		await api.slothlet.restart();

		// A function-backed proxy target owns a non-configurable `prototype`; its answers stay tied to it.
		expect("prototype" in increment).toBe(true);
		expect(Reflect.deleteProperty(increment, "prototype")).toBe(false);
		expect(Reflect.ownKeys(increment)).toContain("prototype");
		// A stale `this` is mapped to its live counterpart.
		expect(await increment.call(counter)).toBe(1);

		// Once the target is non-extensible, reflection answers from the target itself.
		Object.preventExtensions(counter);
		expect(() => Reflect.ownKeys(counter)).not.toThrow();
		expect(() => Object.getPrototypeOf(counter)).not.toThrow();
		expect(() => Object.getOwnPropertyDescriptor(counter, "current")).not.toThrow();
	});

	it("constructs through a held class reference against the new instance", async () => {
		await create();
		// Lazy: a namespace read before materialization is a waiting proxy, which is not constructible —
		// the same as a fresh read, so materialize the namespace first (before and after the restart).
		if (config.mode === "lazy") await api.factory;
		const Widget = api.factory;
		expect(new Widget().generation).toBe(api.conn.generation);
		await api.slothlet.restart();
		if (config.mode === "lazy") await api.factory;
		const instance = new Widget();
		expect(instance.generation).toBe(api.conn.generation);
	});

	it("restarts an instance that was already shut down", async () => {
		await create();
		const oldID = api.slothlet.instance.id;
		await api.slothlet.shutdown();
		await api.slothlet.restart();
		expect(api.slothlet.instance.id).not.toBe(oldID);
		expect(await api.counter.increment()).toBe(1);
	});

	it("still rebuilds when a shutdown routine throws, then re-throws its error", async () => {
		await create(TRACKER_ROUTINES);
		const oldID = api.slothlet.instance.id;
		fixtureState().throwOnShutdown = true;
		let caught = null;
		try {
			await api.slothlet.restart();
		} catch (error) {
			caught = error;
		}
		fixtureState().throwOnShutdown = false;
		expect(caught?.code).toBe("ROUTINE_FAILED");
		expect(api.slothlet.instance.id).not.toBe(oldID);
		expect(await api.counter.increment()).toBe(1);
	});

	it("finishes the internal teardown when the root shutdown hook throws", async () => {
		await create();
		const instance = resolveWrapper(api.counter).____slothlet;
		const oldID = api.slothlet.instance.id;
		instance.userHooks.shutdown = () => {
			throw new Error("hook failure");
		};
		await expect(api.slothlet.restart()).rejects.toThrow("hook failure");
		const ids = await contextRegistryIds();
		expect(ids).not.toContain(oldID);
		expect(await api.counter.increment()).toBe(1);
	});

	it("refuses restart() on an instance with no retained original config", async () => {
		await create();
		resolveWrapper(api.counter).____slothlet._originalConfig = null;
		let caught = null;
		try {
			await api.slothlet.restart();
		} catch (error) {
			caught = error;
		}
		expect(caught?.code).toBe("INSTANCE_NOT_LOADED");
	});

	it("retains an immutable snapshot of the original config", async () => {
		const context = { user: "u" };
		const shared = { tag: "s" };
		const when = new Date(0);
		const bare = Object.create(null);
		bare.flag = true;
		const metadata = { list: [1, { deep: true }], shared, again: shared, when, bare };
		await create({ context, metadata });
		const snapshot = resolveWrapper(api.counter).____slothlet._originalConfig;

		// The snapshot and every nested container are frozen copies, never the caller's objects.
		expect(Object.isFrozen(snapshot)).toBe(true);
		expect(snapshot.metadata).not.toBe(metadata);
		expect(snapshot.metadata).toEqual(metadata);
		expect(Object.isFrozen(snapshot.metadata)).toBe(true);
		expect(snapshot.metadata.list).not.toBe(metadata.list);
		expect(Object.isFrozen(snapshot.metadata.list)).toBe(true);
		expect(snapshot.metadata.list[1]).not.toBe(metadata.list[1]);
		expect(Object.isFrozen(snapshot.metadata.list[1])).toBe(true);
		// A reference shared inside the config stays shared in the copy.
		expect(snapshot.metadata.shared).not.toBe(shared);
		expect(snapshot.metadata.again).toBe(snapshot.metadata.shared);
		// A null-prototype object is copied as a null-prototype object.
		expect(snapshot.metadata.bare).not.toBe(bare);
		expect(Object.getPrototypeOf(snapshot.metadata.bare)).toBe(null);
		expect(Object.isFrozen(snapshot.metadata.bare)).toBe(true);
		// A value that is not a plain object or array (here a Date) is kept as passed.
		expect(snapshot.metadata.when).toBe(when);
		// `context` is kept by identity.
		expect(snapshot.context).toBe(context);

		// A later mutation of the caller's object reaches neither the snapshot nor the restarted instance.
		metadata.list[1].deep = false;
		metadata.list.push(2);
		shared.tag = "changed";
		bare.flag = false;
		expect(snapshot.metadata.list).toEqual([1, { deep: true }]);
		expect(snapshot.metadata.shared.tag).toBe("s");
		expect(snapshot.metadata.bare.flag).toBe(true);

		await api.slothlet.restart();
		const restarted = api.slothlet.metadata.get("counter");
		expect(restarted.list).toEqual([1, { deep: true }]);
		expect(restarted.shared.tag).toBe("s");
		expect(restarted.again.tag).toBe("s");
		expect(restarted.bare.flag).toBe(true);
		expect(restarted.when).toEqual(when);
		// The instance takes its own copy of the context passed in (v4): equal to it, never the object itself.
		expect(resolveWrapper(api.counter).____slothlet.context).toEqual(context);
		expect(resolveWrapper(api.counter).____slothlet.context).not.toBe(context);
	});

	it("refuses a cycle through an array in metadata at creation", async () => {
		const list = [1];
		list.push(list);
		await expect(create({ metadata: { list } })).rejects.toMatchObject({ code: "INVALID_ARGUMENT" });
	});

	it("keeps enumerable symbol keys and an own __proto__ key of nested metadata across restart()", async () => {
		const key = Symbol.for("slothlet.restart.symbolKey");
		const hidden = Symbol("slothlet.restart.hiddenKey");
		const tags = { [key]: 1 };
		Object.defineProperty(tags, hidden, { value: 2, enumerable: false });
		// JSON.parse makes "__proto__" an own data key, not the object's prototype. Metadata refuses it as a key of its
		// own objects; the keys of an object inside an array are user data it does not check.
		const parsed = JSON.parse('{"__proto__": {"polluted": true}, "plain": 1}');
		await create({ metadata: { tags, list: [parsed] } });
		const snapshot = resolveWrapper(api.counter).____slothlet._originalConfig;
		expect(snapshot.metadata.tags[key]).toBe(1);
		expect(Object.getOwnPropertySymbols(snapshot.metadata.tags)).toEqual([key]);
		const copied = snapshot.metadata.list[0];
		expect(copied).not.toBe(parsed);
		expect(Object.getPrototypeOf(copied)).toBe(Object.prototype);
		expect(Object.getOwnPropertyDescriptor(copied, "__proto__")?.value).toEqual({ polluted: true });
		expect(copied.polluted).toBeUndefined();

		// The restarted instance reads the same metadata the first one read from the caller's object.
		const before = api.slothlet.metadata.get("counter");
		await api.slothlet.restart();
		const restarted = api.slothlet.metadata.get("counter");
		expect(Object.getOwnPropertySymbols(restarted.tags)).toEqual(Object.getOwnPropertySymbols(before.tags));
		expect(restarted.tags[key]).toBe(before.tags[key]);
		const item = restarted.list[0];
		expect(Object.getPrototypeOf(item)).toBe(Object.prototype);
		expect(Object.getOwnPropertyDescriptor(item, "__proto__")?.value).toEqual({ polluted: true });
		expect(item.polluted).toBeUndefined();
		expect(item.plain).toBe(1);
	});

	if (config.mode === "lazy") {
		it("forwards a held lazy waiting reference to the new instance", async () => {
			await create();
			// Taken before `counter` materializes: a waiting proxy for `counter.increment`.
			const increment = api.counter.increment;
			await api.slothlet.restart();
			expect(await increment()).toBe(1);
			expect(typeof increment.name).toBe("string");
		});
	}
});

describe("api.slothlet.restart() (#504) > a held array reference", () => {
	let api;
	let root;

	beforeEach(async () => {
		root = path.resolve("tmp", `restart-array-${process.pid}-${Date.now()}`);
		await mkdir(root, { recursive: true });
		// One array shared by every import of the module, so the test can reach the array the api fronts.
		globalThis.__slothletRestartSparseItems = [1, 2, 3];
		await writeFile(path.join(root, "list.mjs"), "export default globalThis.__slothletRestartSparseItems;\n");
	});

	afterEach(async () => {
		api = await shutdownTestApi(api);
		delete globalThis.__slothletRestartSparseItems;
		await rm(root, { recursive: true, force: true });
	});

	it("shortens a sparse array of the largest length through a held reference without walking every index", async () => {
		api = await slothlet({ base: root, mode: "eager", silent: true });
		const items = api.list;
		await api.slothlet.restart();
		globalThis.__slothletRestartSparseItems.length = 4294967295;
		expect(items.length).toBe(4294967295);
		Object.defineProperty(items, "length", { value: 2 });
		expect(items.length).toBe(2);
		expect(globalThis.__slothletRestartSparseItems).toEqual([1, 2]);
	}, 10000);
});

describe.each(getMatrixConfigs({}))("api.slothlet.restart() (#504) > a held reference's member reads (#1308) > $name", ({ config }) => {
	let api;
	let root;

	beforeEach(async () => {
		root = path.resolve("tmp", `restart-holder-${process.pid}-${Date.now()}`);
		await mkdir(path.join(root, "holder"), { recursive: true });
		await mkdir(path.join(root, "extra"), { recursive: true });
		await writeFile(
			path.join(root, "holder", "deep.mjs"),
			'/**\n * restart() fixture (#1308): a lazy leaf of `holder`, read through a held reference, with a\n * member of its own (`fn`) a chain below a stand-in can reach.\n *\n * @param {string} x - Input.\n * @returns {string} Echo.\n */\nexport default Object.assign(function deep(x) {\n\treturn `deep:${x}`;\n}, { fn: () => "fn" });\n'
		);
		await writeFile(
			path.join(root, "holder", "other.mjs"),
			'/**\n * restart() fixture (#1308): a second member, so `deep` stays a lazy leaf of `holder`.\n *\n * @returns {string} Value.\n */\nexport const other = () => "other";\n'
		);
		await writeFile(
			path.join(root, "extra", "plugin.mjs"),
			'/**\n * restart() fixture (#1308): mounted at runtime, so its path is gone after the restart.\n *\n * @returns {string} Value.\n */\nexport function ping() {\n\treturn "plugin";\n}\n'
		);
	});

	afterEach(async () => {
		api = await shutdownTestApi(api);
		await rm(root, { recursive: true, force: true });
	});

	/**
	 * Boot the fixture api for the current matrix config.
	 * @returns {Promise<object>} The api.
	 */
	async function create() {
		api = await slothlet({ ...config, base: root, silent: true });
		return api;
	}

	it("reads a member a held stand-in's node does not hold as undefined across a restart, as it did before it", async () => {
		await create();
		// The reference is kept before the node loads (a waiting stand-in in lazy); `rr` is the member the
		// node does not hold, read through it.
		const held = api.holder.deep;
		const missing = held.rr;
		await api.holder.deep;
		expect(await missing).toBeUndefined();
		await api.slothlet.restart();
		await api.holder.deep;
		expect(await missing).toBeUndefined();
		expect(await missing?.x).toBeUndefined();
	});

	it("still refuses a held reference whose path no longer exists", async () => {
		await create();
		await api.slothlet.api.add("plugin", path.join(root, "extra"), { id: "restart-holder-plugin" });
		const plugin = api.plugin;
		expect(await plugin.ping()).toBe("plugin");

		await api.slothlet.restart();
		expect(api.plugin).toBeUndefined();
		let caught = null;
		try {
			await plugin.ping();
		} catch (error) {
			caught = error;
		}
		expect(caught?.code).toBe("RESTART_REFERENCE_UNRESOLVED");
	});

	it("keeps a held stand-in's read of a member the node holds working across the restart", async () => {
		await create();
		// `r` is the chain below a stand-in for the unloaded `deep`, read before the node loads.
		const held = api.holder.deep;
		const r = held.fn;
		await api.holder.deep;
		expect(await r()).toBe("fn");

		await api.slothlet.restart();
		await api.holder.deep;
		expect(await r()).toBe("fn");
	});

	it("refuses a held reference to a member the restart's tree no longer holds, as eager's held node is refused", async () => {
		await writeFile(
			path.join(root, "holder", "deep.mjs"),
			'/**\n * restart() fixture (#1308): `gone` is held only until the file is rewritten before the restart.\n *\n * @param {string} x - Input.\n * @returns {string} Echo.\n */\nexport default Object.assign(function deep(x) {\n\treturn `deep:${x}`;\n}, { fn: () => "fn", gone: () => "old" });\n'
		);
		await create();
		// In lazy the reference is a stand-in kept before the node loads; once loaded it is the node, as eager's is.
		const held = api.holder.deep;
		const gone = held.gone;
		await api.holder.deep;
		expect(await gone()).toBe("old");
		await writeFile(
			path.join(root, "holder", "deep.mjs"),
			'/**\n * restart() fixture (#1308): the file as the restart reads it, without `gone`.\n *\n * @param {string} x - Input.\n * @returns {string} Echo.\n */\nexport default Object.assign(function deep(x) {\n\treturn `deep:${x}`;\n}, { fn: () => "fn" });\n'
		);
		await api.slothlet.restart();
		await api.holder.deep;
		expect(api.holder.deep.gone).toBeUndefined();
		// The path is gone: the node held there is refused, never answered from the tree the restart replaced.
		const settle = async (read) => {
			try {
				return { value: await read() };
			} catch (error) {
				return { code: error?.code };
			}
		};
		expect(await settle(async () => await gone)).toEqual({ code: "RESTART_REFERENCE_UNRESOLVED" });
		expect(await settle(() => gone())).toEqual({ code: "RESTART_REFERENCE_UNRESOLVED" });
	});

	it("reads a chain below a member the node does not hold as undefined across a restart, as it did before it", async () => {
		await create();
		// Eager hands the loaded node out at once: the member reads undefined and a read below it is the plain-JS
		// TypeError, with nothing kept to hold across the restart. Only a stand-in kept before the load holds the chain.
		if (config.mode !== "lazy") {
			expect(() => api.holder.deep.rr.x).toThrow(TypeError);
			return;
		}
		const held = api.holder.deep;
		const below = held.rr.x;
		await api.holder.deep;
		expect(await below).toBeUndefined();
		await api.slothlet.restart();
		await api.holder.deep;
		expect(await below).toBeUndefined();
	});
});
