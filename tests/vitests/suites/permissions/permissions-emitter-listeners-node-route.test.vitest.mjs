/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-emitter-listeners-node-route.test.vitest.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T20:34:39-08:00 (1797741279)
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
import { EventEmitter, getEventListeners } from "node:events";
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

/**
 * #1761 — an emitter a method returns, read by another module through the view it is handed across a module line
 * (PERMISSIONS.md, "Values that cross between modules"): a leaf of the same root module refused writes in the emitter's
 * subtree, and a module mounted with `api.add` that a second one hands the emitter on to, are each handed a listener
 * the rules refuse them as a stand-in every use of which is refused, through `listeners` and `rawListeners` alike,
 * under either attribution. A module handed the emitter as itself holds the value and gets the functions themselves: a
 * leaf of the same module with no write rule between them, and a module mounted with `api.add` that the root module may
 * write, which an emitter reaches as plain data (its listener table is not read for code). A module the rules allow,
 * the host, and every module with the permission system disabled get the functions themselves too; a module's own
 * listener comes back as itself.
 */
const EXT = resolve("api_tests/api_test_emitter_listeners_node_route/ext");
const RELAY = resolve("api_tests/api_test_emitter_listeners_node_route/relay");
const RETURNED = [];
for (const name of ["layRet", "plainRet"]) for (const reader of ["listeners", "rawListeners"]) RETURNED.push([name, reader]);
const DENY_WRITES = [
	{ caller: "guest.**", target: "lay.**:write", effect: "deny" },
	{ caller: "guest.**", target: "plain.**:write", effect: "deny" }
];
const DENY_EXT = [{ caller: "ext.**", target: "registrar.**", effect: "deny" }];
const REFUSED = { length: 1, kind: "function", result: { refused: "PERMISSION_DENIED" } };
const RAN = { length: 1, kind: "function", result: "secret" };
const CROSS_MATRIX = [];
for (const { mode, runtime } of MATRIX) for (const attribution of ["precise", "fast"]) CROSS_MATRIX.push({ mode, runtime, attribution });

/**
 * The name the `api.add` module reads a relayed emitter under.
 * @param {string} name - `layRet` or `plainRet`.
 * @returns {string} The relayed name.
 */
const relayed = (name) => (name === "layRet" ? "relayLayRet" : "relayPlainRet");

describe.each(CROSS_MATRIX)(
	"Permissions > a returned emitter's listener table across a module line (#1761) > $mode / $runtime / $attribution",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.registrar.reg.clear();
			await api?.slothlet.shutdown();
			api = undefined;
		});

		/**
		 * Boot the fixture, mount the `api.add` modules, load every node and register the registrar's listeners.
		 * @param {object} permissions - The permissions config, without the attribution.
		 * @returns {Promise<void>}
		 */
		const boot = async (permissions) => {
			api = await slothlet({
				base: BASE,
				mode: settings.mode,
				runtime: settings.runtime,
				silent: true,
				permissions: { ...permissions, caller: { attribution: settings.attribution } }
			});
			await api.slothlet.api.add("relay", RELAY, { id: "relay" });
			await api.slothlet.api.add("ext", EXT, { id: "ext" });
			for (const [folder, file] of [
				["lay", "ret"],
				["plain", "ret"],
				["registrar", "reg"],
				["guest", "probe"],
				["relay", "hub"],
				["ext", "probe"]
			])
				await api[folder][file];
			await api.registrar.reg.register();
		};

		/** How many times the registrar's listeners have run. */
		const runs = () => globalThis.__s1761Runs ?? 0;

		it.each(RETURNED)("a leaf refused writes there and refused the registering leaf gets a stand-in: %s.%s", async (name, reader) => {
			await boot({ policy: "allow", rules: [...DENY_REGISTRAR, ...DENY_WRITES] });
			const before = runs();
			expect(await withSuppressedSlothletErrorOutput(() => api.guest.probe.table(name, reader))).toEqual(REFUSED);
			expect(runs()).toBe(before);
		});

		it.each(RETURNED)("a module mounted with api.add refused the registering leaf gets a stand-in: %s.%s", async (name, reader) => {
			await boot({ policy: "allow", rules: DENY_EXT });
			const before = runs();
			expect(await withSuppressedSlothletErrorOutput(() => api.ext.probe.table(relayed(name), reader))).toEqual(REFUSED);
			expect(runs()).toBe(before);
		});

		it.each(RETURNED)("a leaf handed the emitter as itself gets the listener itself: %s.%s", async (name, reader) => {
			await boot({ policy: "allow", rules: DENY_REGISTRAR });
			const before = runs();
			expect(await api.guest.probe.table(name, reader)).toEqual(RAN);
			expect(runs()).toBe(before + 1);
		});

		it.each(RETURNED)("a module the root module may write is handed the emitter as itself: %s.%s", async (name, reader) => {
			await boot({ policy: "allow", rules: DENY_EXT });
			const before = runs();
			expect(await api.ext.probe.table(name, reader)).toEqual(RAN);
			expect(runs()).toBe(before + 1);
		});

		it.each(RETURNED)("a leaf refused writes there gets its own listener as itself: %s.%s", async (name, reader) => {
			await boot({ policy: "allow", rules: [...DENY_REGISTRAR, ...DENY_WRITES] });
			expect(await api.guest.probe.own(name, reader)).toEqual({ found: true, result: "own" });
		});

		it.each(RETURNED)("a module mounted with api.add gets its own listener as itself: %s.%s", async (name, reader) => {
			await boot({ policy: "allow", rules: DENY_EXT });
			expect(await api.ext.probe.own(relayed(name), reader)).toEqual({ found: true, result: "own" });
		});

		it.each(RETURNED)("modules the rules allow get the listeners themselves across the line: %s.%s", async (name, reader) => {
			await boot({ policy: "allow", rules: DENY_WRITES });
			const before = runs();
			expect(await api.guest.probe.table(name, reader)).toEqual(RAN);
			expect(await api.ext.probe.table(relayed(name), reader)).toEqual(RAN);
			expect(runs()).toBe(before + 2);
		});

		it.each(RETURNED)("the host gets the listeners themselves from a returned emitter: %s.%s", async (name, reader) => {
			await boot({ policy: "allow", rules: [...DENY_REGISTRAR, ...DENY_WRITES, ...DENY_EXT] });
			const before = runs();
			const list = api[name === "layRet" ? "lay" : "plain"].ret.get()[reader]("evt");
			expect(list).toHaveLength(1);
			expect(list[0]()).toBe("secret");
			expect(runs()).toBe(before + 1);
		});

		it.each(RETURNED)("nothing is held across the line with the permission system disabled: %s.%s", async (name, reader) => {
			await boot({ mode: "disabled", rules: [...DENY_REGISTRAR, ...DENY_WRITES, ...DENY_EXT] });
			const before = runs();
			expect(await api.guest.probe.table(name, reader)).toEqual(RAN);
			expect(await api.ext.probe.table(relayed(name), reader)).toEqual(RAN);
			expect(runs()).toBe(before + 2);
		});
	}
);

/**
 * #1761 — every route a module can take to an emitter's listener table, outside a run and inside one: the host's
 * `run()` with full and with partial isolation, and one the reading leaf opens itself with `self.slothlet.context.run`.
 * The emitter's own `listeners` and `rawListeners`, called on it and steered onto it (`.call`, `.bind`,
 * `Reflect.apply`), Node's `getEventListeners`, Node's own readers run with the emitter as `this`, and the table
 * `_events` read, listed and described: a module the rules refuse the leaf that registered a listener gets a stand-in
 * that refuses every use by each of them, read through an emitter node of every shape, with and without a rule
 * refusing it writes there, and through the view a module is handed of an emitter a method returns. Its own listener
 * comes back as itself by each route; a module the rules allow, the host and every module with the permission system
 * disabled get the functions themselves; an emitter handed over as itself is read as the reader holds it.
 */
const ROUTES = [
	"listeners",
	"rawListeners",
	"call",
	"bind",
	"reflect",
	"getEventListeners",
	"protoListeners",
	"protoRawListeners",
	"events",
	"reflectEvents",
	"valuesEvents",
	"describedEvents"
];
const PLACES = ["outside", "full", "partial", "leafRun"];
const NODE_SHAPES = ["layAlone", "plainAlone", "layNest", "plainNest", "sharedLay", "sharedPlain"];
const HELD = { kind: "function", result: { refused: "PERMISSION_DENIED" } };
const OWN = { found: true, result: "own" };
/** The routes that hand the listener as the emitter's readers return it; the rest read the table through the node. */
const READER_ROUTES = ["listeners", "rawListeners", "call", "bind", "reflect", "getEventListeners"];

/**
 * What the reader's own listener answers by each route at every place: a function that runs as it, never a stand-in,
 * and outside a run the listener itself from the emitter's readers.
 * @returns {Record<string, Record<string, *>>} The answers by place and route.
 */
const ownAnswers = () =>
	Object.fromEntries(
		PLACES.map((place) => [
			place,
			Object.fromEntries(
				ROUTES.map((how) => [how, place === "outside" && READER_ROUTES.includes(how) ? OWN : expect.objectContaining({ result: "own" })])
			)
		])
	);

const SECRET = { kind: "function", result: "secret" };

/**
 * The same answer for every route at every place given.
 * @param {*} answer - The answer.
 * @param {string[]} [places] - The places.
 * @returns {Record<string, Record<string, *>>} The answers by place and route.
 */
const everyRoute = (answer, places = PLACES) =>
	Object.fromEntries(places.map((place) => [place, Object.fromEntries(ROUTES.map((how) => [how, answer]))]));

/**
 * The host's own routes to an emitter's first listener for `evt`.
 * @type {Record<string, function(EventEmitter): *>}
 */
const HOST_ROUTES = {
	listeners: (em) => em.listeners("evt")[0],
	rawListeners: (em) => em.rawListeners("evt")[0],
	call: (em) => em.listeners.call(em, "evt")[0],
	bind: (em) => em.listeners.bind(em)("evt")[0],
	reflect: (em) => Reflect.apply(em.listeners, em, ["evt"])[0],
	getEventListeners: (em) => getEventListeners(em, "evt")[0],
	protoListeners: (em) => EventEmitter.prototype.listeners.call(em, "evt")[0],
	protoRawListeners: (em) => EventEmitter.prototype.rawListeners.call(em, "evt")[0],
	events: (em) => em._events.evt,
	reflectEvents: (em) => Reflect.get(em._events, "evt"),
	valuesEvents: (em) => Object.values(em._events)[Object.keys(em._events).indexOf("evt")],
	describedEvents: (em) => Object.getOwnPropertyDescriptor(em, "_events").value.evt
};

describe.each(CROSS_MATRIX)(
	"Permissions > every route to an emitter's listener table (#1761) > $mode / $runtime / $attribution",
	(settings) => {
		let api;

		afterEach(async () => {
			await api?.registrar.reg.clear();
			await api?.slothlet.shutdown();
			api = undefined;
		});

		/**
		 * Boot the fixture, mount the `api.add` modules, load every node and register the registrar's listeners.
		 * @param {object} permissions - The permissions config, without the attribution.
		 * @returns {Promise<void>}
		 */
		const boot = async (permissions) => {
			api = await slothlet({
				base: BASE,
				mode: settings.mode,
				runtime: settings.runtime,
				silent: true,
				permissions: { ...permissions, caller: { attribution: settings.attribution } }
			});
			await api.slothlet.api.add("relay", RELAY, { id: "relay" });
			await api.slothlet.api.add("ext", EXT, { id: "ext" });
			for (const [folder, file] of [
				["lay", "alone"],
				["plain", "alone"],
				["lay", "nest"],
				["plain", "nest"],
				["shared", "lay"],
				["shared", "plain"],
				["lay", "ret"],
				["plain", "ret"],
				["registrar", "reg"],
				["guest", "probe"],
				["relay", "hub"],
				["ext", "probe"]
			])
				await api[folder][file];
			await api.registrar.reg.register();
		};

		/** How many times the registrar's listeners have run. */
		const runs = () => globalThis.__s1761Runs ?? 0;

		/**
		 * Take every route at each place, as a reader's leaf does.
		 * @param {object} reader - The reading leaf's node (`api.guest.probe` or `api.ext.probe`).
		 * @param {string} name - Which emitter.
		 * @param {boolean} own - Whether to take the routes back to the reader's own listener.
		 * @param {string[]} [places] - The places.
		 * @returns {Promise<Record<string, Record<string, *>>>} The answers by place and route.
		 */
		const take = async (reader, name, own, places = PLACES) => {
			const out = {};
			for (const place of places) {
				out[place] = {};
				for (const how of ROUTES) {
					const once = () => (own ? reader.ownRoute(name, how) : reader.route(name, how));
					out[place][how] = await withSuppressedSlothletErrorOutput(() => {
						if (place === "outside") return once();
						if (place === "leafRun") return own ? reader.ownRouteInRun(name, how) : reader.routeInRun(name, how);
						return api.slothlet.context.scope({ context: {}, isolation: place, fn: once });
					});
				}
			}
			return out;
		};

		it.each(NODE_SHAPES)("a module refused the registering leaf gets a stand-in by every route, in runs and out: %s", async (name) => {
			await boot({ policy: "allow", rules: DENY_REGISTRAR });
			const before = runs();
			expect(await take(api.guest.probe, name, false)).toEqual(everyRoute(HELD));
			expect(runs()).toBe(before);
		});

		it.each([...NODE_SHAPES, "layRet", "plainRet"])(
			"a module refused writes there and refused the registering leaf gets a stand-in by every route: %s",
			async (name) => {
				await boot({ policy: "allow", rules: [...DENY_REGISTRAR, ...DENY_WRITES] });
				const before = runs();
				expect(await take(api.guest.probe, name, false)).toEqual(everyRoute(HELD));
				expect(runs()).toBe(before);
			}
		);

		it.each(["relayLayRet", "relayPlainRet"])(
			"a module mounted with api.add refused the registering leaf gets a stand-in by every route: %s",
			async (name) => {
				await boot({ policy: "allow", rules: DENY_EXT });
				const before = runs();
				expect(await take(api.ext.probe, name, false)).toEqual(everyRoute(HELD));
				expect(runs()).toBe(before);
			}
		);

		it.each(["layRet", "plainRet"])("a leaf handed the emitter as itself gets the listener itself by every route: %s", async (name) => {
			await boot({ policy: "allow", rules: DENY_REGISTRAR });
			const before = runs();
			expect(await take(api.guest.probe, name, false)).toEqual(everyRoute(SECRET));
			expect(runs()).toBe(before + PLACES.length * ROUTES.length);
		});

		it.each(["layRet", "plainRet"])(
			"a module the root module may write is handed the emitter as itself by every route: %s",
			async (name) => {
				await boot({ policy: "allow", rules: DENY_EXT });
				const before = runs();
				expect(await take(api.ext.probe, name, false, ["outside", "leafRun"])).toEqual(everyRoute(SECRET, ["outside", "leafRun"]));
				expect(runs()).toBe(before + 2 * ROUTES.length);
			}
		);

		it.each(NODE_SHAPES)("a module refused the registering leaf gets its own listener by every route: %s", async (name) => {
			await boot({ policy: "allow", rules: DENY_REGISTRAR });
			expect(await take(api.guest.probe, name, true)).toEqual(ownAnswers());
		});

		it.each(["layRet", "plainRet"])("a leaf refused writes there gets its own listener by every route: %s", async (name) => {
			await boot({ policy: "allow", rules: [...DENY_REGISTRAR, ...DENY_WRITES] });
			expect(await take(api.guest.probe, name, true)).toEqual(ownAnswers());
		});

		it.each(["relayLayRet", "relayPlainRet"])("a module mounted with api.add gets its own listener by every route: %s", async (name) => {
			await boot({ policy: "allow", rules: DENY_EXT });
			expect(await take(api.ext.probe, name, true)).toEqual(ownAnswers());
		});

		it.each([...NODE_SHAPES, "layRet", "plainRet"])(
			"a module the rules allow gets the listener itself by every route: %s",
			async (name) => {
				await boot({ policy: "allow", rules: DENY_WRITES });
				const before = runs();
				expect(await take(api.guest.probe, name, false)).toEqual(everyRoute(SECRET));
				expect(runs()).toBe(before + PLACES.length * ROUTES.length);
			}
		);

		it.each([...NODE_SHAPES, "layRet", "plainRet"])(
			"nothing is held by any route with the permission system disabled: %s",
			async (name) => {
				await boot({ mode: "disabled", rules: [...DENY_REGISTRAR, ...DENY_WRITES] });
				const before = runs();
				expect(await take(api.guest.probe, name, false)).toEqual(everyRoute(SECRET));
				expect(runs()).toBe(before + PLACES.length * ROUTES.length);
			}
		);

		it.each(Object.keys(EMITTERS))("the host gets the listener itself by every route, in a run and out: %s", async (name) => {
			await boot({ policy: "allow", rules: [...DENY_REGISTRAR, ...DENY_WRITES] });
			const before = runs();
			/**
			 * Take every host route and run what each found.
			 * @returns {Record<string, *>} The answers by route.
			 */
			const hostRoutes = () =>
				Object.fromEntries(
					ROUTES.map((how) => {
						const entry = HOST_ROUTES[how](EMITTERS[name](api));
						return [how, { kind: typeof entry, result: typeof entry === "function" ? entry() : null }];
					})
				);
			const outside = hostRoutes();
			const inRun = await api.slothlet.context.run({}, hostRoutes);
			expect({ outside, inRun }).toEqual({ outside: everyRoute(SECRET, ["x"]).x, inRun: everyRoute(SECRET, ["x"]).x });
			expect(runs()).toBe(before + 2 * ROUTES.length);
		});
	}
);
