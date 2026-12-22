/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/module-proxy-refused-reader-traps.test.vitest.mjs
 *	@Date: 2026-12-19T17:47:07-08:00 (1797731227)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T21:52:14-08:00 (1797832334)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A module's own Proxy runs none of its traps for a reader that may not call its node.
 *
 * @description
 * The nodes are the self-named `rpx/rpx.mjs`, whose default is a Proxy over a plain object, and `cpx/cpx.mjs` (in its
 * own tree), whose default is a Proxy over a class instance. Every trap of either notes itself in a shared record
 * (`lib/log.mjs`) before it answers as its target does, with a named export beside it. The `user` module of each tree
 * awaits the node (`await self.rpx`, which looks `then` up on it) and then reads `box`, asks `"box" in`, describes `box`,
 * lists the keys, serializes the node (`JSON.stringify`, which looks `toJSON` up), converts it to a string (`String`,
 * which looks `Symbol.toPrimitive` up), tests it with `instanceof`, asks its prototype, asks whether it takes new
 * members, or writes it (a delete, an assignment, a definition). Under rules that refuse `user` the call of the node
 * (the node and everything below it, or only its calls), a read is refused with `PERMISSION_DENIED` (`instanceof`
 * throws, as a read of the node's members does) and the record holds nothing for it: the reader is checked before the
 * Proxy is asked anything, the `then` lookup of the await included, which answers as a Proxy holding no `then` does. A
 * write meets the write rules the same way: refused where the rules refuse the write (the node and below), taken where
 * they refuse only the calls. Whether the node takes new members is answered by the node itself, which asks the Proxy
 * nothing, so that route is answered for every reader.
 *
 * The one place the Proxy runs is a lazy node's first load, which the reader's await starts: the load reads the
 * Proxy as its definer under no caller, apart from the read that asked for it (docs/PERMISSIONS.md). Those rows hold the
 * record up to the await to what the same load records when it runs in the background (`loader.materialize`) with no
 * reader at all, and the record after the await to nothing. Eager and lazy; async and live; before and after the first load.
 *
 * A reader the rules allow is answered as plain JavaScript answers the plain Proxy: for every route the record is the
 * one the same operation on a fresh plain Proxy with the same target and the same noting handler records — one ask of
 * each kind the plain Proxy runs, no more (a read, a description, a listing with one descriptor per key, the
 * serialization, the string conversion's three lookups, the prototype, the extensibility question, the writes). The
 * prototype and `instanceof` are answered from the Proxy — an object Proxy reports `Object.prototype`, one over a
 * class instance the class's — with the count pinned here.
 */
import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import slothlet from "@cldmv/slothlet";
import { calls, reset, note } from "../../../../api_tests/api_test_module_proxy_traps/lib/log.mjs";
import { ROUTES } from "../../../../api_tests/api_test_module_proxy_traps/lib/touch.mjs";

/**
 * The nodes the rows touch, each with the tree it lives in.
 * @type {Array<{name: string, base: string}>}
 */
const TARGETS = [
	{ name: "rpx", base: resolve("api_tests/api_test_module_proxy_traps/api") },
	{ name: "cpx", base: resolve("api_tests/api_test_module_proxy_traps/class-api") }
];

const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ mode, runtime })));

const deny = (target) => ({ caller: "user.**", target, effect: "deny" });

/**
 * The rules that refuse `user` the call of the node.
 * @type {Object<string, function(string): object[]>}
 */
const RULES = {
	"the node and below": (name) => [deny(name), deny(`${name}.**`)],
	"the node's calls": (name) => [deny(`${name}:call`), deny(`${name}.**:call`)]
};

/** What the record holds where the await settled. @type {string} */
const AWAITED = "awaited";

/** What an `await` of the plain Proxy records: its `get` trap, for `then`, once. @type {string[]} */
const PLAIN_THEN = ["get:then"];

/** The routes a read of the node is, which a reader refused the call is refused. @type {string[]} */
const REFUSED_READS = ["read", "has", "descriptor", "keys", "json", "string", "instanceof", "prototype", "extensible"];

/** The routes a write to the node is, which the write rules decide. @type {string[]} */
const WRITES = ["remove", "assign", "define"];

/** What the Proxy's own write trap records for each write route. @type {Object<string, string>} */
const WRITE_TRAPS = { remove: "deleteProperty:a", assign: "set:a", define: "defineProperty:a" };

/** The routes whose record is the plain Proxy's own, held to the same operation on a fresh twin. @type {string[]} */
const PLAIN_RECORDS = [
	"read",
	"has",
	"descriptor",
	"keys",
	"json",
	"string",
	"instanceof",
	"prototype",
	"extensible",
	"remove",
	"assign",
	"define",
	"inspect"
];

/**
 * The target each plain twin stands over: the same shape the fixtures' targets have.
 * @param {string} name - The node the twin twins.
 * @returns {object} The target.
 */
function twinTarget(name) {
	if (name === "cpx")
		return new (class {
			box = { s: "SECRET" };
			a = 1;
			/**
			 * A method of the class.
			 * @returns {string} "m".
			 */
			m() {
				return "m";
			}
		})();
	return { box: { s: "SECRET" }, a: 1 };
}

/**
 * The noting handler the fixtures' Proxies run, over a twin: every trap notes itself before it answers as the target does.
 * @returns {object} The handler.
 */
function notedHandler() {
	const KEYED = new Set(["get", "set", "has", "deleteProperty", "getOwnPropertyDescriptor", "defineProperty"]);
	const handler = {};
	for (const trap of [
		"get",
		"set",
		"has",
		"deleteProperty",
		"ownKeys",
		"getOwnPropertyDescriptor",
		"defineProperty",
		"getPrototypeOf",
		"setPrototypeOf",
		"isExtensible",
		"preventExtensions"
	])
		handler[trap] = (...args) => {
			note(trap, KEYED.has(trap) ? args[1] : undefined);
			return Reflect[trap](...args);
		};
	return handler;
}

/**
 * What the same operation on a fresh plain Proxy records: the twin is built per call, so a writing route leaves no
 * trace in the next one.
 * @param {string} name - The node the twin twins.
 * @param {string} route - A key of {@link ROUTES}.
 * @returns {string[]} The record.
 */
function plainRecord(name, route) {
	reset();
	void ROUTES[route](new Proxy(twinTarget(name), notedHandler()));
	return [...calls];
}

const instances = [];

afterEach(async () => {
	while (instances.length)
		await instances
			.pop()
			.shutdown()
			.catch(() => {});
});

/**
 * Build the api of a tree under the rules.
 */
async function boot({ mode, runtime }, base, rules, extra = {}) {
	const api = await slothlet({ base, mode, runtime, silent: true, permissions: { mode: "on", policy: "allow", rules }, ...extra });
	instances.push(api);
	return api;
}

/**
 * What a lazy node's first load records with no reader: the load the background materialization runs.
 */
async function loadAlone(config, base, rules) {
	reset();
	const api = await boot(config, base, rules, { loader: { materialize: true } });
	await api.slothlet.materialize.wait();
	return [...calls];
}

describe("an await of the plain Proxy", () => {
	it.each(TARGETS)("records what the allowed reader's await of the loaded node $name records", async ({ name, base }) => {
		const { default: plain } = await import(pathToFileURL(resolve(base, name, `${name}.mjs`)).href);
		reset();
		await plain;
		expect([...calls]).toEqual(PLAIN_THEN);
	});
});

describe("the record holds the traps the Proxy runs", () => {
	it.each(TARGETS)("for a reader that may call the node $name", async ({ base }) => {
		const api = await boot({ mode: "eager", runtime: "async" }, base, [deny("nothing.here")]);
		await api.user;
		reset();
		expect(await api.user.touch("read")).toBe("answered");
		expect(calls.slice(calls.indexOf(AWAITED) + 1).some((entry) => entry.endsWith(":box"))).toBe(true);
	});
});

describe.each(CONFIGS)("a reader refused the call of a node holding a module's own Proxy ($mode, $runtime)", (config) => {
	const cases = TARGETS.flatMap(({ name }) =>
		Object.keys(RULES).flatMap((rules) =>
			["before the first load", "after the first load"].flatMap((load) => REFUSED_READS.map((route) => [name, rules, load, route]))
		)
	);

	it.each(cases)("%s, rules on %s, %s, by %s: the Proxy runs no trap for it", async (name, rules, load, route) => {
		const { base } = TARGETS.find((target) => target.name === name);
		const loading = config.mode === "lazy" && load === "before the first load";
		const alone = loading ? await loadAlone(config, base, RULES[rules](name)) : [];
		const api = await boot(config, base, RULES[rules](name));
		await api.user;
		if (load === "after the first load") await api[name];
		reset();
		expect(await api.user.touch(route)).toBe("PERMISSION_DENIED");
		const mark = calls.indexOf(AWAITED);
		expect(mark).toBeGreaterThanOrEqual(0);
		expect(calls.slice(mark + 1)).toEqual([]);
		expect(calls.slice(0, mark)).toEqual(alone);
	});

	it.each(TARGETS.flatMap((target) => WRITES.map((route) => [target.name, route])))(
		"%s, rules on the node and below, %s: the write is refused and the Proxy runs no write trap for it",
		async (name, route) => {
			const { base } = TARGETS.find((target) => target.name === name);
			const api = await boot(config, base, RULES["the node and below"](name));
			await api.user;
			if (config.mode === "lazy") await api[name];
			reset();
			expect(await api.user.touch(route)).toBe("PERMISSION_DENIED");
			const mark = calls.indexOf(AWAITED);
			// The write never lands; what slothlet's own machinery asks the node before the refusal is not pinned here.
			expect(calls.slice(mark + 1).some((entry) => entry.startsWith(`${WRITE_TRAPS[route].split(":")[0]}:`))).toBe(false);
		}
	);

	it.each(TARGETS.flatMap((target) => WRITES.map((route) => [target.name, route])))(
		"%s, rules on the node's calls only, %s: the write reaches the Proxy's own trap",
		async (name, route) => {
			const { base } = TARGETS.find((target) => target.name === name);
			const api = await boot(config, base, RULES["the node's calls"](name));
			await api.user;
			if (config.mode === "lazy") await api[name];
			reset();
			expect(await api.user.touch(route)).toBe("answered");
			const mark = calls.indexOf(AWAITED);
			// The Proxy's own write trap runs, as the same write on the plain Proxy runs it; the asks beside it are not pinned.
			expect(calls.slice(mark + 1)).toContain(WRITE_TRAPS[route]);
		}
	);
});

describe.each(CONFIGS)("a reader the rules allow runs the traps the plain Proxy runs ($mode, $runtime)", (config) => {
	const cases = TARGETS.flatMap(({ name }) =>
		["before the first load", "after the first load"].flatMap((load) => PLAIN_RECORDS.map((route) => [name, load, route]))
	);

	it.each(cases)("%s, %s, by %s", async (name, load, route) => {
		const { base } = TARGETS.find((target) => target.name === name);
		const api = await boot(config, base, [deny("nothing.here")]);
		await api.user;
		if (load === "after the first load") await api[name];
		reset();
		expect(await api.user.touch(route)).toBe("answered");
		const mark = calls.indexOf(AWAITED);
		// The record up to the await is taken before the plain twin's own record resets the shared log.
		const before = calls.slice(0, mark);
		expect(calls.slice(mark + 1)).toEqual(plainRecord(name, route));
		// The loaded node's `then` lookup; a lazy node's first load, which the await starts, records the load before it.
		if (config.mode === "eager" || load === "after the first load") expect(before).toEqual(PLAIN_THEN);
	});

	it.each(TARGETS.flatMap(({ name }) => ["before the first load", "after the first load"].map((load) => [name, load])))(
		"%s, %s: the write reaches the Proxy's own trap",
		async (name, load) => {
			const { base } = TARGETS.find((target) => target.name === name);
			const api = await boot(config, base, [deny("nothing.here")]);
			await api.user;
			if (load === "after the first load") await api[name];
			for (const route of WRITES) {
				reset();
				expect(await api.user.touch(route)).toBe("answered");
				const mark = calls.indexOf(AWAITED);
				// The Proxy's own write trap runs, as the same write on the plain Proxy runs it; the asks beside it are not pinned.
				expect(calls.slice(mark + 1)).toContain(WRITE_TRAPS[route]);
			}
		}
	);

	it.each(TARGETS.flatMap(({ name }) => ["before the first load", "after the first load"].map((load) => [name, load])))(
		"%s, %s: the prototype is the plain Proxy's own, asked of it",
		async (name, load) => {
			const { base } = TARGETS.find((target) => target.name === name);
			const api = await boot(config, base, [deny("nothing.here")]);
			await api.user;
			if (load === "after the first load") await api[name];
			reset();
			expect(await api.user.touch("prototype")).toBe("answered");
			expect(await api.user.touch("instanceof")).toBe("answered");
			const mark = calls.indexOf(AWAITED);
			// The Proxy is asked its prototype, as plain JavaScript asks it; the runs of the ask are not pinned here.
			expect(calls.slice(mark + 1)).toContain("getPrototypeOf");
		}
	);
});

describe.each(CONFIGS)("the module closes its own Proxy's target ($mode, $runtime)", (config) => {
	it("the extensibility ask runs the Proxy's isExtensible once per ask, for the module and the host", async () => {
		const base = resolve("api_tests/api_test_module_proxy_traps/extensible-api");
		const api = await boot(config, base, [deny("nothing.here")]);
		await api.user;
		if (config.mode === "lazy") await api.xpx;
		// Open, the module's ask of the node runs the Proxy's isExtensible once, and answers what it says.
		reset();
		expect(await api.user.touch("xpx", "extensible")).toBe("answered");
		expect(calls.slice(calls.indexOf(AWAITED) + 1)).toEqual(["isExtensible"]);
		// The host's own ask of the node runs it once too, as the reader's ask does.
		reset();
		expect(Object.isExtensible(api.xpx)).toBe(true);
		expect([...calls]).toEqual(["isExtensible"]);
		// The module closes its own target: no trap of the Proxy runs for it.
		reset();
		expect(await api.user.touch("xpx", "close")).toBe("answered");
		expect(calls.some((entry) => entry === "isExtensible" || entry === "preventExtensions")).toBe(false);
		// After it, the module's ask runs the Proxy's isExtensible once, which answers false, and the shells are
		// brought in step with it: the first ask settles them, which lists the Proxy's members, asks each one's
		// descriptor and its prototype once, as the module; a second ask runs the Proxy's isExtensible alone, one
		// run per ask.
		reset();
		expect(await api.user.touch("xpx", "extensible")).toBe("answered");
		expect(calls.slice(calls.indexOf(AWAITED) + 1)).toEqual([
			"isExtensible",
			"ownKeys",
			"getOwnPropertyDescriptor:v",
			"getOwnPropertyDescriptor:a",
			"getPrototypeOf"
		]);
		reset();
		expect(await api.user.touch("xpx", "extensible")).toBe("answered");
		expect(calls.slice(calls.indexOf(AWAITED) + 1)).toEqual(["isExtensible"]);
		// The host's ask after the close answers false, the Proxy asked once per ask, as the module's does.
		reset();
		expect(Object.isExtensible(api.xpx)).toBe(false);
		expect([...calls]).toEqual(["isExtensible"]);
		reset();
		expect(Object.isExtensible(api.xpx)).toBe(false);
		expect([...calls]).toEqual(["isExtensible"]);
	});
});
