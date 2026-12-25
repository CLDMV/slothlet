/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-emitter-registrant.test.vitest.mjs
 *	@Date: 2026-12-24T03:19:07-08:00 (1798111147)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T04:34:44-08:00 (1798115684)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview #1579 / #1751 — who a listener registered through an emitter node's own method (`bus.plain.on(...)`)
 * runs as. The code that made the call decides, one call out from the node: a module's code registers for that module,
 * the host's own code registers for the host, and code nothing can be told for registers with no standing (nothing is
 * thrown, and what its flow reads through the api is refused). Lazy answers as eager does.
 *
 * @module tests/vitests/suites/permissions/permissions-emitter-registrant
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { AsyncResource } from "node:async_hooks";
import { on as eventsOn, once } from "node:events";
import vm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, it, expect, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";
import { SlothletError } from "@cldmv/slothlet/errors";
import { getMatrixConfigs } from "../../setup/vitest-helper.mjs";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../api_tests/api_test_emitter_registrant/api");

/** `Promise.prototype.then` before any instance is up. */
const NATIVE_THEN = Promise.prototype.then;

const SHAPES = ["plain", "lay"];
const ATTRIBUTIONS = ["precise", "fast"];

/** What every rule set lets the guest do: load a module from a `data:` URL and compile code from a string. */
const CAPABILITIES = [
	{ caller: "guest.**", target: "capability:imports", effect: "allow" },
	{ caller: "guest.**", target: "capability:code", effect: "allow" }
];
const GUEST_DENIED = [{ caller: "guest.**", target: "vault.**", effect: "deny" }, ...CAPABILITIES];
const BUS_DENIED = [{ caller: "bus.**", target: "vault.**", effect: "deny" }, ...CAPABILITIES];

const DENIED = "PERMISSION_DENIED";

const out = () => (globalThis.__registrant ??= []);
const settle = async () => {
	for (let turn = 0; turn < 30; turn++) await new Promise((resolve) => setImmediate(resolve));
};

/** Wait for the first answer to arrive (a lazy leaf loads from disk before it answers), then for the rest to settle. */
const arrived = async (list = out()) => {
	const deadline = Date.now() + 2000;
	while (list.length === 0 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 5));
	await settle();
};

/** The host's own listener. */
const hostListener = (api) => async () => {
	try {
		out().push(await api.vault.box.get());
	} catch (error) {
		out().push(error?.code ?? String(error));
	}
};

describe.each(getMatrixConfigs())("Permissions > who registered through an emitter node (#1579) > $name", ({ name, config }) => {
	const live = name.includes("LIVE");
	let api;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
		globalThis.__registrant = [];
		globalThis.__registrantMade = null;
	});

	const build = async (permissions) => (api = await slothlet({ ...config, base: DIR, ...(permissions ? { permissions } : {}) }));
	const on = (rules, attribution = "precise") => build({ policy: "allow", rules, caller: { attribution } });

	/** What the listeners answered when the host, then the guest, emits. */
	const emitted = async (shape) => {
		await settle();
		out().length = 0;
		await api.bus[shape].emit("evt");
		await arrived();
		const host = out().splice(0);
		await api.guest.g.emit(shape);
		await arrived();
		return { host, guest: out().splice(0) };
	};
	const both = (answer) => ({ host: [answer], guest: [answer] });

	/** The api as each state of a lazy node leaves it: untouched, loaded, or held as a reference read before the load. */
	const REGISTRARS = {
		cold: async (shape, listener) => api.bus[shape].on("evt", listener),
		warm: async (shape, listener) => {
			await api.bus[shape].listenerCount("evt");
			return api.bus[shape].on("evt", listener);
		},
		held: async (shape, listener) => {
			const node = api.bus[shape];
			const register = node.on;
			await node.listenerCount("evt");
			return register.call(node, "evt", listener);
		},
		call: async (shape, listener) => api.bus[shape].on.call(api.bus[shape], "evt", listener),
		apply: async (shape, listener) => api.bus[shape].on.apply(api.bus[shape], ["evt", listener])
	};
	const STATES = SHAPES.flatMap((shape) => Object.keys(REGISTRARS).map((state) => [shape, state]));

	it.each(STATES)("the host's own registration runs as the host: %s, %s", async (shape, state) => {
		// On a lazy node that has not loaded, the live runtime refuses the host's `on.call` / `on.apply`: Node is handed
		// the node as `this` there, and its own read of the emitter is gated.
		if (live && name.includes("LAZY") && (state === "call" || state === "apply")) return;
		for (const rules of [GUEST_DENIED, BUS_DENIED]) {
			await on(rules);
			await REGISTRARS[state](shape, hostListener(api));
			expect(await emitted(shape)).toEqual(both("vault"));
			await api.shutdown();
			api = null;
		}
	});

	it.each(STATES)("a host callback a module's call runs registers for the host: %s, %s", async (shape, state) => {
		await on(GUEST_DENIED);
		await api.guest.g.callHost(() => REGISTRARS[state](shape, hostListener(api)));
		expect(await emitted(shape)).toEqual(both("vault"));
	});

	it.each(SHAPES)("a host callback registers for the host after it has awaited: %s", async (shape) => {
		await on(GUEST_DENIED);
		await api.guest.g.callHost(async () => {
			await null;
			await api.bus[shape].on("evt", hostListener(api));
		});
		expect(await emitted(shape)).toEqual(both("vault"));
	});

	const PAIRS = SHAPES.flatMap((shape) => ATTRIBUTIONS.map((attribution) => [shape, attribution]));

	it.each(PAIRS)("a module's function a host callback registers stays the module's: %s, %s", async (shape, attribution) => {
		await on(GUEST_DENIED, attribution);
		await api.guest.g.viaHostCallback((listener) => api.bus[shape].on("evt", listener));
		expect(await emitted(shape)).toEqual(both(DENIED));
	});

	/** A module's code the host registers at top level, or from a callback the module's call runs. */
	const GIVEN = ["giveOwn", "giveHelper", "giveData", "giveEval"];
	const GIVEN_ROWS = GIVEN.flatMap((give) => PAIRS.map(([shape, attribution]) => [give, shape, attribution]));

	it.each(GIVEN_ROWS)("a module's listener the host registers is not the host's: %s, %s, %s", async (give, shape, attribution) => {
		await on(GUEST_DENIED, attribution);
		const listener = await api.guest.g[give]();
		await api.bus[shape].on("evt", listener);
		expect(await emitted(shape)).toEqual(both(DENIED));
	});

	it.each(GIVEN_ROWS)("nor one registered from a callback the module's call runs: %s, %s, %s", async (give, shape, attribution) => {
		await on(GUEST_DENIED, attribution);
		const listener = await api.guest.g[give]();
		await api.guest.g.callHost(() => api.bus[shape].on("evt", listener));
		expect(await emitted(shape)).toEqual(both(DENIED));
	});

	it.each(PAIRS)("a module's data: code making the call in the module's own call registers for it: %s, %s", async (shape, attribution) => {
		await on(GUEST_DENIED, attribution);
		// A node that has not loaded is gated when the call is made, and code nothing can be told for is refused there.
		const refusal = await api.guest.g.regViaData(shape).then(
			() => null,
			(error) => error.code
		);
		if (refusal !== null) return expect([name.includes("LAZY"), refusal]).toEqual([true, DENIED]);
		const got = await emitted(shape);
		if (!live) return expect(got).toEqual(both(DENIED));
		// The live runtime gives `self` only while a module is executing, so a `data:` listener that reads it where none
		// is gets `CONTEXT_NOT_ACTIVE_SELF`.
		for (const answers of [got.host, got.guest]) {
			expect(answers).toHaveLength(1);
			expect([DENIED, "CONTEXT_NOT_ACTIVE_SELF"]).toContain(answers[0]);
		}
	});

	it.each(PAIRS)("a module registering its own or its data: listener is that module: %s, %s", async (shape, attribution) => {
		for (const register of ["regOwn", "regData"]) {
			await on(GUEST_DENIED, attribution);
			await api.guest.g[register](shape);
			expect(await emitted(shape)).toEqual(both(DENIED));
			await api.shutdown();
			api = null;
		}
	});

	it.each(SHAPES)("the host calling a module's helper that registers gives the module the listener: %s", async (shape) => {
		await on([{ caller: "reader.**", target: "guest.**", effect: "deny" }, ...CAPABILITIES]);
		const register = await api.guest.g.giveRegister();
		const listener = hostListener(api);
		globalThis.__registrantMade = listener;
		await register(api.bus.plain, listener);
		expect(await api.reader.d.raw()).toBe(false);
		await api.shutdown();
		api = null;
		await on([{ caller: "reader.**", target: "guest.**", effect: "deny" }, ...CAPABILITIES]);
		globalThis.__registrantMade = listener;
		await api.bus.plain.on("evt", listener);
		expect(await api.reader.d.raw(), shape).toBe(true);
	});

	it("handed code registers for the module that wrote it, under the call it runs inside", async () => {
		const read = async (denied) => {
			await on([...(denied ? [{ caller: denied, target: "vault.**", effect: "deny" }] : []), ...CAPABILITIES]);
			await api.author.go();
			await settle();
			out().length = 0;
			await api.bus.plain.emit("evt");
			await arrived();
			const answers = out().splice(0);
			await api.shutdown();
			api = null;
			return answers;
		};
		expect(await read(null)).toEqual(["vault"]);
		expect(await read("author.**")).toEqual([DENIED]);
		expect(await read("runner.**")).toEqual([DENIED]);
		await on([{ caller: "reader.**", target: "author.**", effect: "deny" }, ...CAPABILITIES]);
		await api.author.go();
		expect(await api.reader.d.raw()).toBe(false);
	});

	it.each(SHAPES)("host code in a resource's scope a module's call entered registers for the host: %s", async (shape) => {
		await on(GUEST_DENIED);
		const resource = new AsyncResource("registrant-row");
		await api.guest.g.inScope(resource, async () => {
			await null;
			await api.bus[shape].on("evt", hostListener(api));
		});
		expect(await emitted(shape)).toEqual(both("vault"));
	});

	it.each(SHAPES)("a job queued from that scope registers with no standing: %s", async (shape) => {
		if (live) return;
		await on(GUEST_DENIED);
		await api.bus[shape].listenerCount("evt");
		const node = api.bus[shape];
		const listener = hostListener(api);
		const resource = new AsyncResource("registrant-row");
		await api.guest.g.inScope(resource, () => queueMicrotask(node.on.bind(node, "evt", listener)));
		expect(await emitted(shape)).toEqual(both(DENIED));
	});

	/**
	 * Registrations whose maker nothing can tell, with no module in the flow. Each registers. On the async runtime
	 * every read its flow makes is refused; on the live runtime it is carried unpinned, as the emitter's own
	 * registration is there, and so runs as far as whoever sets it off.
	 */
	const UNTOLD = {
		data: async (node, listener) => {
			const { reg } = await import(/* @vite-ignore */ "data:text/javascript,export const reg=(n,f)=>n.on('evt',f)");
			await reg(node, listener);
		},
		eval: async (node, listener) => {
			await new Function("n", "f", "return n.on('evt', f)")(node, listener);
		},
		microtask: async (node, listener) => {
			queueMicrotask(node.on.bind(node, "evt", listener));
		},
		nextTick: async (node, listener) => {
			process.nextTick(node.on.bind(node, "evt", listener));
		}
	};
	const UNTOLD_ROWS = SHAPES.flatMap((shape) => Object.keys(UNTOLD).map((how) => [how, shape]));

	it.each(UNTOLD_ROWS)("a registration made from %s throws nothing and gets no standing: %s", async (how, shape) => {
		await on(GUEST_DENIED);
		await api.bus[shape].listenerCount("evt");
		await UNTOLD[how](api.bus[shape], hostListener(api));
		await settle();
		expect(await api.bus[shape].listenerCount("evt")).toBe(1);
		expect(await emitted(shape)).toEqual(live ? { host: ["vault"], guest: [DENIED] } : both(DENIED));
	});

	it.each(SHAPES)("the host recursing in its own code is still the host: %s", async (shape) => {
		await on(GUEST_DENIED);
		await api.bus[shape].listenerCount("evt");
		const node = api.bus[shape];
		const listener = hostListener(api);
		const deep = (depth) => (depth === 0 ? node.on("evt", listener) : deep(depth - 1));
		await deep(1100);
		expect(await emitted(shape)).toEqual(both("vault"));
	});

	it.each(SHAPES)("a registration reached only through 1,100 frames of a package's recursion gets no standing: %s", async (shape) => {
		await on(GUEST_DENIED);
		await api.bus[shape].listenerCount("evt");
		const root = mkdtempSync(path.join(os.tmpdir(), "registrant-"));
		try {
			const dir = path.join(root, "node_modules", "deep");
			mkdirSync(dir, { recursive: true });
			writeFileSync(path.join(dir, "index.mjs"), "export const deep = (depth, fn) => (depth === 0 ? fn() : deep(depth - 1, fn));\n");
			const { deep } = await import(/* @vite-ignore */ pathToFileURL(path.join(dir, "index.mjs")).href);
			const node = api.bus[shape];
			await deep(1100, node.on.bind(node, "evt", hostListener(api)));
		} finally {
			rmSync(root, { recursive: true, force: true });
		}
		expect(await emitted(shape)).toEqual(live ? { host: ["vault"], guest: [DENIED] } : both(DENIED));
	});

	it.each(SHAPES)("Node's own functions registering for the host: %s", async (shape) => {
		await on(GUEST_DENIED);
		await api.bus[shape].listenerCount("evt");
		const events = eventsOn(api.bus[shape], "evt");
		const waiting = once(api.bus[shape], "evt");
		await api.bus[shape].once("evt", hostListener(api));
		await api.bus[shape].emit("evt");
		await waiting;
		expect((await events.next()).done).toBe(false);
		await events.return();
		await arrived();
		expect(out()).toEqual(["vault"]);
	});

	it.each(SHAPES)("a node of the api registered as the listener runs: %s", async (shape) => {
		await on(GUEST_DENIED);
		await api.bus[shape].on("evt", api.vault.box.record);
		await api.bus[shape].emit("evt");
		await arrived();
		expect(out()).toEqual(["vault"]);
	});

	it.each(SHAPES)("the host's registration stands whatever a module did to the stack settings: %s", async (shape) => {
		await on(GUEST_DENIED);
		const formatter = Error.prepareStackTrace;
		const limit = Error.stackTraceLimit;
		Error.prepareStackTrace = () => "changed";
		Error.stackTraceLimit = 0;
		try {
			await api.bus[shape].on("evt", hostListener(api));
		} finally {
			Error.prepareStackTrace = formatter;
			Error.stackTraceLimit = limit;
		}
		expect(await emitted(shape)).toEqual(both("vault"));
	});

	const UNCHECKED = [
		["no permissions", undefined],
		["off", { mode: "off", rules: GUEST_DENIED }],
		["disabled", { mode: "disabled", rules: GUEST_DENIED }]
	];

	it.each(UNCHECKED)("with %s every registration runs and reads", async (_mode, permissions) => {
		for (const shape of SHAPES) {
			await build(permissions);
			await api.bus[shape].on("evt", hostListener(api));
			await api.guest.g.viaHostCallback((listener) => api.bus[shape].on("evt", listener));
			await api.bus[shape].on("evt", await api.guest.g.giveData());
			await api.guest.g.regViaData(shape);
			await UNTOLD.eval(api.bus[shape], hostListener(api));
			await UNTOLD.microtask(api.bus[shape], hostListener(api));
			await settle();
			const { host, guest } = await emitted(shape);
			// The `data:` listener the host registered reads `self` from the host's flow, which on the live runtime has none.
			const expected = [...Array(5).fill("vault"), live ? "CONTEXT_NOT_ACTIVE_SELF" : "vault"].sort();
			expect([...host].sort(), shape).toEqual(expected);
			expect([...guest].sort(), shape).toEqual(expected);
			await api.shutdown();
			api = null;
		}
	});

	it.each([["on", { policy: "allow", rules: GUEST_DENIED }], ...UNCHECKED])(
		"the host's first call into a module that throws gets its own error: permissions %s",
		async (_mode, permissions) => {
			await build(permissions);
			const direct = await Promise.resolve()
				.then(() => api.guest.g.throwsType())
				.catch((error) => error);
			expect(direct).toBeInstanceOf(TypeError);
			expect(direct).not.toBeInstanceOf(SlothletError);
			await api.shutdown();
			api = null;
			await build(permissions);
			await api.runner.b.run(() => 0);
			const nested = await api.runner.b.run(async () => api.guest.g.throwsType()).catch((error) => error);
			expect(nested).toBeInstanceOf(TypeError);
		}
	);

	/** What a `data:` module hands back: code nothing can be told for. */
	const dataModule = async (source) => import(/* @vite-ignore */ `data:text/javascript,${source}`);

	/** The errors `run` throws, and those thrown where nothing catches them while it and its jobs settle. */
	const uncaught = async (run) => {
		const listeners = process.listeners("uncaughtException");
		const thrown = [];
		process.removeAllListeners("uncaughtException");
		process.on("uncaughtException", (error) => thrown.push(error?.code ?? String(error)));
		try {
			try {
				await run();
			} catch (error) {
				thrown.push(error?.code ?? String(error));
			}
			await settle();
		} finally {
			process.removeAllListeners("uncaughtException");
			for (const listener of listeners) process.on("uncaughtException", listener);
		}
		return thrown;
	};

	const ORDERS = [["host first"], ["guest first"]];

	it.each(ORDERS)("two calls queued on one node that has not loaded each keep their own answer: %s", async (order) => {
		await on(GUEST_DENIED);
		const guest = await api.guest.g.giveReader();
		const { read } = await dataModule("export const read=(a)=>a.vault.box.get()");
		const answers = [];
		const settled = async (call) => {
			try {
				return await call();
			} catch (error) {
				return error?.code ?? String(error);
			}
		};
		await api.bus.plain.on("evt", async () => {
			const host = () => settled(() => api.vault.box.get());
			const module = () => settled(() => guest());
			const data = () => settled(() => read(api));
			const calls = order === "host first" ? [host, module, data] : [data, module, host];
			const results = await Promise.all(calls.map((call) => call()));
			answers.push(...(order === "host first" ? results : results.reverse()));
		});
		await api.bus.plain.emit("evt");
		await arrived(answers);
		expect(answers).toEqual(["vault", DENIED, DENIED]);
	});

	const NODE_ROWS = SHAPES.flatMap((shape) => ["on", "once", "prependListener"].map((method) => [method, shape]));

	it.each(NODE_ROWS)("a node the host registers as the listener runs as the host: %s, %s", async (method, shape) => {
		for (const listener of [() => api.vault.box.record, () => (value) => api.vault.box.record(value)]) {
			await on(GUEST_DENIED);
			await api.bus[shape][method]("evt", listener());
			out().length = 0;
			await api.guest.g.emit(shape);
			await arrived();
			expect(out()).toEqual(["vault"]);
			await api.shutdown();
			api = null;
		}
	});

	it.each(SHAPES)("a node a module registers as the listener stays the module's: %s", async (shape) => {
		await on(GUEST_DENIED);
		const thrown = await uncaught(async () => {
			try {
				await api.guest.g.regNode(shape);
				out().length = 0;
				await api.bus[shape].emit("evt");
			} catch (error) {
				expect(error?.code).toBe(DENIED);
			}
		});
		expect(out()).toEqual([]);
		expect(thrown.filter((code) => code !== DENIED)).toEqual([]);
	});

	it("a node a module's code queues from the host's listener is refused", async () => {
		// The live runtime carries a job queued inside the host's flow as the host's own.
		if (live) return;
		await on(GUEST_DENIED);
		const queue = await api.guest.g.giveQueue();
		const { queueNode } = await dataModule("export const queueNode=(a)=>queueMicrotask(a.vault.box.record)");
		await api.vault.box.get();
		await api.bus.plain.on("evt", () => queue());
		await api.bus.plain.on("evt", () => queueNode(api));
		out().length = 0;
		const thrown = await uncaught(() => api.bus.plain.emit("evt"));
		expect(out()).toEqual([]);
		expect(thrown).toEqual([DENIED, DENIED]);
	});

	it.each(SHAPES)("code named as slothlet's entering function is not taken for it: %s", async (shape) => {
		await on(GUEST_DENIED);
		const { make } = await dataModule(
			"export const make=(a,out)=>async function slothlet_enterCall(){try{await a.vault.box.record()}catch(e){out.push(e?.code??String(e))}}"
		);
		await api.bus[shape].on("evt", make(api, out()));
		expect(await emitted(shape)).toEqual(both(DENIED));
	});

	it.each(["queueMicrotask", "setTimeout"])("a node the host schedules itself runs: %s", async (scheduler) => {
		await on(GUEST_DENIED);
		await api.vault.box.get();
		out().length = 0;
		const thrown = await uncaught(async () => {
			globalThis[scheduler](api.vault.box.record);
			await new Promise((resolve) => setTimeout(resolve, 20));
		});
		expect(thrown).toEqual([]);
		expect(out()).toEqual(["vault"]);
	});

	it("a module's getter read while the host's queued call is applied stays the module's", async () => {
		await on(GUEST_DENIED);
		const box = await api.guest.g.giveBox();
		const answers = [];
		await api.bus.plain.on("evt", async () => {
			answers.push(await api.runner.b.read(box), await api.vault.box.get());
		});
		await api.bus.plain.emit("evt");
		await arrived(answers);
		expect(answers).toEqual([DENIED, "vault"]);
	});

	it.each(SHAPES)("events.once by the host at top level resolves when a module emits: %s", async (shape) => {
		await on(GUEST_DENIED);
		await api.bus[shape].listenerCount("evt");
		const waiting = once(api.bus[shape], "evt");
		const thrown = await uncaught(() => api.guest.g.emit(shape));
		expect(thrown).toEqual([]);
		await expect(waiting).resolves.toEqual([]);
	});

	it.each(SHAPES)("events.on by the host at top level delivers when a module emits: %s", async (shape) => {
		await on(GUEST_DENIED);
		await api.bus[shape].listenerCount("evt");
		const events = eventsOn(api.bus[shape], "evt");
		await api.guest.g.emit(shape);
		let delivered = 0;
		for await (const event of events) {
			delivered += Array.isArray(event) ? 1 : 0;
			break;
		}
		expect(delivered).toBe(1);
	});

	const METHODS = ["on", "once", "addListener", "prependListener", "prependOnceListener"];
	const STATE_ROWS = METHODS.flatMap((method) => SHAPES.flatMap((shape) => ["cold", "warm"].map((state) => [method, shape, state])));

	/** What one emit by `who` gets from a listener registered through `bus[shape][method]` on a fresh instance. */
	const answered = async (method, shape, state, listener, who) => {
		await on(GUEST_DENIED);
		if (state === "warm") await api.bus[shape].listenerCount("evt");
		await api.bus[shape][method]("evt", listener(api));
		await settle();
		out().length = 0;
		if (who === "host") await api.bus[shape].emit("evt");
		else await api.guest.g.emit(shape);
		await arrived();
		const got = out().splice(0);
		await api.shutdown();
		api = null;
		return got;
	};

	it.each(STATE_ROWS)("the host registering with %s runs as the host: %s, %s", async (method, shape, state) => {
		for (const who of ["host", "guest"]) expect(await answered(method, shape, state, hostListener, who), who).toEqual(["vault"]);
	});

	it.each(STATE_ROWS)("data: code the host registers with %s gets no standing: %s, %s", async (method, shape, state) => {
		const { make } = await dataModule(
			"export const make=(out)=>(a)=>async()=>{try{out.push(await a.vault.box.get())}catch(e){out.push(e?.code??String(e))}}"
		);
		for (const who of ["host", "guest"]) expect(await answered(method, shape, state, make(out()), who), who).toEqual([DENIED]);
	});

	it.each(["cold", "warm"])("an `on` a subclass overrides is the module's code, not a registering method: %s", async (state) => {
		// A call queued on a node that has not loaded runs a class's own method with no node entered, so the override is
		// not held to its module's rules there.
		if (state === "cold" && name.includes("LAZY")) return;
		for (const [rules, answer] of [
			[BUS_DENIED, DENIED],
			[GUEST_DENIED, "vault"]
		]) {
			await on(rules);
			if (state === "warm") await api.bus.over.listenerCount("evt");
			await api.bus.over.on("evt", hostListener(api));
			const got = await emitted("over");
			// The live runtime holds what the guest sets off to the guest, so only the host's emit tells who registered.
			if (live && answer === "vault") expect(got.host, state).toEqual([answer]);
			else expect(got, state).toEqual(both(answer));
			await api.shutdown();
			api = null;
		}
	});

	/** Code compiled under a name of Node's own, each way there is to choose a script's name. */
	const BODY = "api.vault.box.record()";
	const RENAMED = {
		"eval with a sourceURL": async () => (0, eval)(`(api) => ${BODY}\n//# sourceURL=node:events`),
		"a vm.Script filename": async () => new vm.Script(`(api) => ${BODY}`, { filename: "node:events" }).runInThisContext(),
		"a vm.compileFunction filename": async () => vm.compileFunction(`return ${BODY}`, ["api"], { filename: "node:events" }),
		"new Function with a sourceURL": async () => new Function("api", `return ${BODY}\n//# sourceURL=node:events`),
		"a data: module with a sourceURL": async () =>
			(await dataModule(encodeURIComponent(`export const run = (api) => ${BODY};\n//# sourceURL=node:events`))).run
	};
	const RENAMED_ROWS = Object.keys(RENAMED).flatMap((form) => SHAPES.map((shape) => [form, shape]));

	it.each(RENAMED_ROWS)("code named as Node's own is not taken for it: %s, %s", async (form, shape) => {
		const run = await RENAMED[form]();
		for (const listener of [(a) => run.bind(null, a), (a) => () => run(a)]) {
			await on(GUEST_DENIED);
			await api.vault.box.get();
			await api.bus[shape].on("evt", listener(api));
			out().length = 0;
			const thrown = await uncaught(() => api.bus[shape].emit("evt"));
			expect(out()).toEqual([]);
			expect(thrown.filter((code) => code !== DENIED)).toEqual([]);
			await api.shutdown();
			api = null;
		}
	});

	/** How the guest, called from the host's listener, can have the vault's node run. */
	const WAYS = [
		"queueMicrotask",
		"setTimeout",
		"setImmediate",
		"nextTick",
		"then",
		"promisify",
		"queuedPromisify",
		"callbackify",
		"queuedCallbackify",
		"once",
		"emitCall",
		"bound",
		"queuedBound"
	];

	/** What runs and what is thrown when the host's listener calls what `give` hands out. */
	const fromHostListener = async (give) => {
		await on(GUEST_DENIED);
		await api.vault.box.get();
		const call = await give();
		await api.bus.plain.on("evt", () => call());
		out().length = 0;
		const thrown = await uncaught(async () => {
			await api.bus.plain.emit("evt");
			await new Promise((resolve) => setTimeout(resolve, 20));
		});
		return { ran: out().splice(0), thrown: thrown.filter((code) => code !== DENIED) };
	};

	it.each(WAYS)("guest code called from the host's listener gets no standing through %s", async (how) => {
		const got = await fromHostListener(async () => {
			const schedule = await api.guest.g.giveScheduler();
			return () => schedule(how);
		});
		expect(got).toEqual({ ran: [], thrown: [] });
	});

	it("data: code called from the host's listener gets no standing through queueMicrotask", async () => {
		// The live runtime carries a job queued inside the host's flow as the host's own.
		if (live) return;
		const got = await fromHostListener(async () => {
			const { queue } = await dataModule("export const queue=(a)=>queueMicrotask(a.vault.box.record)");
			return () => queue(api);
		});
		expect(got).toEqual({ ran: [], thrown: [] });
	});

	it.each(["thenable", "getter", "proxy"])("a %s the guest emits runs as the guest's when the host's listener touches it", async (kind) => {
		await on(GUEST_DENIED);
		await api.vault.box.get();
		const [value] = await api.guest.g.giveValue(kind);
		const events = eventsOn(api.bus.plain, "evt");
		await api.bus.plain.on("evt", async (sent) => {
			try {
				if (kind === "thenable") await sent;
				else void sent.field;
			} catch (error) {
				expect(error?.code).toBe(DENIED);
			}
		});
		out().length = 0;
		const thrown = await uncaught(() => api.guest.g.emitValue("plain", value));
		await events.return();
		expect(out()).toEqual([]);
		expect(thrown.filter((code) => code !== DENIED)).toEqual([]);
	});

	it.each(SHAPES)("events.once by the host is rejected by the error event: %s", async (shape) => {
		await on(GUEST_DENIED);
		const waiting = once(api.bus[shape], "evt").then(
			() => "resolved",
			(error) => error.message
		);
		await api.guest.g.emitError(shape);
		expect(await waiting).toBe("emitted");
		expect(await api.bus[shape].listenerCount("evt")).toBe(0);
	});

	it.each(SHAPES)("events.once by the host is rejected by its abort signal: %s", async (shape) => {
		await on(GUEST_DENIED);
		const controller = new AbortController();
		const thrown = await uncaught(async () => {
			const waiting = once(api.bus[shape], "evt", { signal: controller.signal }).then(
				() => "resolved",
				(error) => error.name
			);
			await settle();
			controller.abort();
			expect(await waiting).toBe("AbortError");
		});
		expect(thrown).toEqual([]);
		expect(await api.bus[shape].listenerCount("evt")).toBe(0);
	});

	it.each(SHAPES)("events.on by the host ends by the error event and by its abort signal: %s", async (shape) => {
		await on(GUEST_DENIED);
		await api.bus[shape].listenerCount("evt");
		const failing = eventsOn(api.bus[shape], "evt");
		const failed = failing.next().catch((error) => error.message);
		await api.guest.g.emitError(shape);
		expect(await failed).toBe("emitted");
		const controller = new AbortController();
		const thrown = await uncaught(async () => {
			const aborting = eventsOn(api.bus[shape], "evt", { signal: controller.signal });
			const aborted = aborting.next().catch((error) => error.name);
			controller.abort();
			expect(await aborted).toBe("AbortError");
		});
		expect(thrown).toEqual([]);
		expect(await api.bus[shape].listenerCount("evt")).toBe(0);
	});

	it("the async runtime holds no patch of the live runtime's", async () => {
		await on(GUEST_DENIED);
		expect(Promise.prototype.then === NATIVE_THEN).toBe(!live);
	});
});
