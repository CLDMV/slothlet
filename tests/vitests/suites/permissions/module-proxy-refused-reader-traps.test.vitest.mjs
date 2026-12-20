/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/module-proxy-refused-reader-traps.test.vitest.mjs
 *	@Date: 2026-12-19T17:47:07-08:00 (1797731227)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-20T02:14:21-08:00 (1797761661)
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
 * which looks `Symbol.toPrimitive` up), tests it with `instanceof`, asks its prototype or asks whether it takes new
 * members. Under rules that refuse `user` the call of the node (the node and everything below it, or only its calls),
 * the route is refused with `PERMISSION_DENIED` (`instanceof` throws, as a read of the node's members does) and the
 * record holds nothing for it: the reader is checked before the Proxy is asked anything, the `then` lookup of the await
 * included, which answers as a Proxy holding no `then` does. Whether the node takes new members is answered by the node
 * itself, which asks the Proxy nothing, so that route is answered for every reader.
 *
 * The one place the Proxy runs is a lazy node's first load, which the reader's await starts: the load reads the
 * Proxy as its definer under no caller, apart from the read that asked for it (docs/PERMISSIONS.md). Those rows hold the
 * record up to the await to what the same load records when it runs in the background (`loader.materialize`) with no
 * reader at all, and the record after the await to nothing. Eager and lazy; async and live; before and after the first load.
 *
 * A reader the rules allow runs the traps it always ran, in the same order: its await of the loaded node runs the Proxy's
 * `get` trap for `then` once and nothing else, as an `await` of the plain Proxy does, and the record of its membership
 * test, `instanceof`, prototype and extensibility question is the one slothlet recorded for those routes before refused
 * readers were checked first.
 */
import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import slothlet from "@cldmv/slothlet";
import { calls, reset } from "../../../../api_tests/api_test_module_proxy_traps/lib/log.mjs";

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

const ROUTES = ["await", "read", "has", "descriptor", "keys", "json", "string", "instanceof", "prototype", "extensible"];

/** What the record holds where the await settled. @type {string} */
const AWAITED = "awaited";

/**
 * What the Proxy's traps record for a reader the rules allow: for the `then` lookup of an await of the loaded node, what an
 * `await` of the plain Proxy records (its `get` trap, once; see the plain-JS row below), and for each route after it.
 */
const ALLOWED_THEN = ["get:then"];
const ALLOWED_ROUTES = {
	await: [],
	has: ["has:box"],
	instanceof: ["getPrototypeOf", "getPrototypeOf", "getPrototypeOf"],
	prototype: ["getPrototypeOf", "getPrototypeOf", "getPrototypeOf"],
	extensible: []
};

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
		expect([...calls]).toEqual(ALLOWED_THEN);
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
			["before the first load", "after the first load"].flatMap((load) => ROUTES.map((route) => [name, rules, load, route]))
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
		expect(await api.user.touch(route)).toBe(route === "await" || route === "extensible" ? "answered" : "PERMISSION_DENIED");
		const mark = calls.indexOf(AWAITED);
		expect(mark).toBeGreaterThanOrEqual(0);
		expect(calls.slice(mark + 1)).toEqual([]);
		expect(calls.slice(0, mark)).toEqual(alone);
	});
});

describe.each(CONFIGS)("a reader the rules allow runs the traps it always ran ($mode, $runtime)", (config) => {
	const cases = TARGETS.flatMap(({ name }) =>
		["before the first load", "after the first load"].flatMap((load) => Object.keys(ALLOWED_ROUTES).map((route) => [name, load, route]))
	);

	it.each(cases)("%s, %s, by %s", async (name, load, route) => {
		const { base } = TARGETS.find((target) => target.name === name);
		const api = await boot(config, base, [deny("nothing.here")]);
		await api.user;
		if (load === "after the first load") await api[name];
		reset();
		expect(await api.user.touch(route)).toBe("answered");
		const mark = calls.indexOf(AWAITED);
		expect(calls.slice(mark + 1)).toEqual(ALLOWED_ROUTES[route]);
		// The loaded node's `then` lookup; a lazy node's first load, which the await starts, records the load before it.
		if (config.mode === "eager" || load === "after the first load") expect(calls.slice(0, mark)).toEqual(ALLOWED_THEN);
	});
});
