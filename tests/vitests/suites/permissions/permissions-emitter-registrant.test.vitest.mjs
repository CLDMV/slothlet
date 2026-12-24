/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-emitter-registrant.test.vitest.mjs
 *	@Date: 2026-12-24T03:19:07-08:00 (1798111147)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-24T03:21:46-08:00 (1798111306)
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

import path from "node:path";
import { AsyncResource } from "node:async_hooks";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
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
		await settle();
		const host = out().splice(0);
		await api.guest.g.emit(shape);
		await settle();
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
		await api.guest.g.regViaData(shape);
		expect(await emitted(shape)).toEqual(both(DENIED));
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
			await api.author.go.go();
			await settle();
			out().length = 0;
			await api.bus.plain.emit("evt");
			await settle();
			const answers = out().splice(0);
			await api.shutdown();
			api = null;
			return answers;
		};
		expect(await read(null)).toEqual(["vault"]);
		expect(await read("author.**")).toEqual([DENIED]);
		expect(await read("runner.**")).toEqual([DENIED]);
		await on([{ caller: "reader.**", target: "author.**", effect: "deny" }, ...CAPABILITIES]);
		await api.author.go.go();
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

	it.each(SHAPES)("Node's own functions registering for the host: %s", async (shape) => {
		await on(GUEST_DENIED);
		await api.bus[shape].listenerCount("evt");
		const waiting = once(api.bus[shape], "evt");
		await api.bus[shape].once("evt", hostListener(api));
		await api.bus[shape].emit("evt");
		await waiting;
		await settle();
		expect(out()).toEqual(["vault"]);
	});

	it.each(SHAPES)("a node of the api registered as the listener runs: %s", async (shape) => {
		await on(GUEST_DENIED);
		await api.bus[shape].on("evt", api.vault.box.record);
		await api.bus[shape].emit("evt");
		await settle();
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
			expect(host, shape).toEqual(Array(6).fill("vault"));
			expect(guest, shape).toEqual(Array(6).fill("vault"));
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

	it("the async runtime holds no patch of the live runtime's", async () => {
		await on(GUEST_DENIED);
		expect(Promise.prototype.then === NATIVE_THEN).toBe(!live);
	});
});
