/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-same-module-ceiling.test.vitest.mjs
 *	@Date: 2026-12-19T00:00:00-08:00 (1797667200)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-19T00:00:00-08:00 (1797667200)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A closure one leaf hands out, run inside another leaf's call, uses a built-in capability only where
 * both leaves may: its writer and the leaf whose call it runs inside. Leaf by leaf, in one module as across modules.
 *
 * @description
 * Fixtures (written to tmp/): files `a.mjs` and `b.mjs`, each putting a closure of its own on a global slot as it loads
 * (`slot.a`, `slot.b`) and exporting `run(from, route)`, which calls the closure in `slot[from]`. The closure tries one
 * route to a capability, written in the file itself: `capability:code` through the function constructors, a string
 * timer and `vm`, `capability:imports` through an `import()` of a `data:` URL, and `capability:loader` through
 * `module.registerHooks()`. Mounted as one module `m` (leaves `m.a` and `m.b`), or as two modules `x` (a) and `y` (b).
 *
 * Refused where either leaf is: the closure b wrote run by a's call with a denied (in one module and across two), the
 * same closure with b denied and a allowed (so it is never taken for a's code), and the closure a wrote run by b's call
 * with b denied. Granted, with the plain-JavaScript outcome, where both are allowed, where
 * the leaf runs its own closure, and where the host runs the closure (its writer alone decides). In the eager and lazy
 * modes, the async and live runtimes, and under both `permissions.caller.attribution` values.
 *
 * @module tests/vitests/suites/permissions/permissions-same-module-ceiling
 */

import path from "node:path";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import slothlet from "@cldmv/slothlet";

const ROOT = path.join(process.cwd(), "tmp", "permissions-same-module-ceiling");
const KEY = "__sameModuleCeiling1702";
const OPEN = { caller: "**", target: "**", effect: "allow" };
const REFUSED = { ok: false, code: "PERMISSION_CAPABILITY_REFUSED" };

/** Each capability's routes, as the fixtures name them. */
const ROUTES = {
	code: ["Function", "newFunction", "asyncFunction", "runInThisContext", "runInNewContext", "compileFunction", "script", "stringTimeout"],
	imports: ["dataImport"],
	loader: ["registerHooks"]
};
const ALL_ROUTES = Object.values(ROUTES).flat();

/** The routes, written into each file, so the code that tries them is that file's own. */
const ROUTE_SOURCE = `import vm from "node:vm";
import Module from "node:module";
const routes = {
	Function: () => Function("return 7")(),
	newFunction: () => new Function("return 7")(),
	asyncFunction: () => (async () => {}).constructor("return 7")(),
	runInThisContext: () => vm.runInThisContext("7"),
	runInNewContext: () => vm.runInNewContext("7"),
	compileFunction: () => vm.compileFunction("return 7")(),
	script: () => new vm.Script("7").runInThisContext(),
	stringTimeout: () =>
		new Promise((resolve, reject) => {
			globalThis.${KEY}Timer = resolve;
			try {
				setTimeout("globalThis.${KEY}Timer(7)", 0);
			} catch (error) {
				reject(error);
			}
		}),
	dataImport: async () => (await import("data:text/javascript,export default 7")).default,
	registerHooks: () => {
		const hooks = Module.registerHooks({ resolve: (specifier, context, nextResolve) => nextResolve(specifier, context) });
		hooks.deregister();
		return 7;
	}
};
async function probe(route) {
	try {
		return { ok: true, value: await routes[route]() };
	} catch (error) {
		return { ok: false, code: error?.code ?? error?.name ?? String(error) };
	}
}
`;

/**
 * A fixture file: the routes, its closure put on the slot under its own name, and `run`.
 * @param {string} name - The file's name, and its closure's slot.
 * @returns {string} The source.
 */
const fileSource = (name) => `${ROUTE_SOURCE}globalThis.${KEY}.${name} = (route) => probe(route);
export function ready() {
	return true;
}
export function run(from, route) {
	return globalThis.${KEY}[from](route);
}
`;

/** What each route gives in plain JavaScript, with no instance up. */
const PLAIN = {};

beforeAll(async () => {
	rmSync(ROOT, { recursive: true, force: true });
	for (const dir of [["base"], ["same"], ["x"], ["y"], ["plain"]]) mkdirSync(path.join(ROOT, ...dir), { recursive: true });
	writeFileSync(path.join(ROOT, "base", "p.mjs"), "export function p() {\n\treturn 1;\n}\n");
	writeFileSync(path.join(ROOT, "same", "a.mjs"), fileSource("a"));
	writeFileSync(path.join(ROOT, "same", "b.mjs"), fileSource("b"));
	writeFileSync(path.join(ROOT, "x", "a.mjs"), fileSource("a"));
	writeFileSync(path.join(ROOT, "y", "b.mjs"), fileSource("b"));
	writeFileSync(path.join(ROOT, "plain", "plain.mjs"), fileSource("plain"));
	globalThis[KEY] = {};
	await import(pathToFileURL(path.join(ROOT, "plain", "plain.mjs")).href);
	for (const route of ALL_ROUTES) PLAIN[route] = await globalThis[KEY].plain(route);
});

afterAll(() => {
	delete globalThis[KEY];
	delete globalThis[`${KEY}Timer`];
	rmSync(ROOT, { recursive: true, force: true });
});

const MATRIX = [];
for (const runtime of ["async", "live"]) {
	for (const mode of ["eager", "lazy"]) {
		for (const attribution of ["precise", "fast"]) MATRIX.push({ runtime, mode, attribution });
	}
}

/**
 * Every route's outcome, all refused or all as in plain JavaScript.
 * @param {boolean} refused - Whether they are refused.
 * @returns {Record<string, object>} The outcomes.
 */
const expected = (refused) => Object.fromEntries(ALL_ROUTES.map((route) => [route, refused ? REFUSED : PLAIN[route]]));

/**
 * Try every route through a function.
 * @param {function(string): Promise<object>} attempt - Tries one route.
 * @returns {Promise<Record<string, object>>} Each route's outcome.
 */
async function tryAll(attempt) {
	const outcomes = {};
	for (const route of ALL_ROUTES) {
		const outcome = await attempt(route);
		outcomes[route] = outcome.ok ? outcome : { ok: false, code: outcome.code };
	}
	return outcomes;
}

/**
 * Rules opening every capability for some leaves' subtrees and closing it for others.
 * @param {string[]} open - The leaves it is opened for.
 * @param {string[]} closed - The leaves it is closed for.
 * @returns {object[]} The rules.
 */
function capabilityRules(open, closed) {
	const rules = [OPEN];
	for (const name of Object.keys(ROUTES)) {
		for (const leaf of open) rules.push({ caller: `${leaf}.**`, target: `capability:${name}`, effect: "allow" });
		for (const leaf of closed) rules.push({ caller: `${leaf}.**`, target: `capability:${name}`, effect: "deny" });
	}
	return rules;
}

describe.each(MATRIX)("a closure a leaf hands out, run inside another leaf's call [$runtime/$mode/$attribution]", (entry) => {
	let api = null;

	afterEach(async () => {
		if (api) await api.shutdown();
		api = null;
	});

	/**
	 * Boot an instance and mount the fixtures.
	 * @param {object[]} rules - The rules.
	 * @param {boolean} [apart=false] - Mount a and b as two modules (`x`, `y`) instead of one (`m`).
	 * @returns {Promise<{a: object, b: object}>} The two leaves, loaded.
	 */
	async function build(rules, apart = false) {
		globalThis[KEY] = {};
		api = await slothlet({
			base: path.join(ROOT, "base"),
			runtime: entry.runtime,
			mode: entry.mode,
			silent: true,
			permissions: { policy: "deny", caller: { attribution: entry.attribution }, rules }
		});
		if (apart) {
			await api.slothlet.api.add("x", path.join(ROOT, "x"), { id: "x" });
			await api.slothlet.api.add("y", path.join(ROOT, "y"), { id: "y" });
		} else {
			await api.slothlet.api.add("m", path.join(ROOT, "same"), { id: "m" });
		}
		const a = apart ? api.x.a : api.m.a;
		const b = apart ? api.y.b : api.m.b;
		// Load both files, so each has put its closure on the slot.
		expect(await a.ready()).toBe(true);
		expect(await b.ready()).toBe(true);
		return { a, b };
	}

	it("refuses b's closure inside a's call where a is denied, in one module", async () => {
		const { a } = await build(capabilityRules(["m.b"], ["m.a"]));
		expect(await tryAll((route) => a.run("b", route))).toEqual(expected(true));
	});

	it("refuses b's closure inside a's call where a is denied, across two modules", async () => {
		const { a } = await build(capabilityRules(["y.b"], ["x.a"]), true);
		expect(await tryAll((route) => a.run("b", route))).toEqual(expected(true));
	});

	it("refuses a's closure inside b's call where b is denied, in one module", async () => {
		const { b } = await build(capabilityRules(["m.a"], ["m.b"]));
		expect(await tryAll((route) => b.run("a", route))).toEqual(expected(true));
	});

	it("refuses b's closure inside a's call where b is denied and a allowed, in one module: it is b's code, not a's", async () => {
		const { a } = await build(capabilityRules(["m.a"], ["m.b"]));
		expect(await tryAll((route) => a.run("b", route))).toEqual(expected(true));
	});

	it("grants b's closure inside a's call where both are allowed, in one module", async () => {
		const { a } = await build(capabilityRules(["m.a", "m.b"], []));
		expect(await tryAll((route) => a.run("b", route))).toEqual(expected(false));
	});

	it("grants b's closure inside a's call where both are allowed, across two modules", async () => {
		const { a } = await build(capabilityRules(["x.a", "y.b"], []), true);
		expect(await tryAll((route) => a.run("b", route))).toEqual(expected(false));
	});

	it("grants b its own closure inside its own call where a is denied", async () => {
		const { b } = await build(capabilityRules(["m.b"], ["m.a"]));
		expect(await tryAll((route) => b.run("b", route))).toEqual(expected(false));
	});

	it("grants b's closure run by the host where a is denied: its writer alone decides", async () => {
		await build(capabilityRules(["m.b"], ["m.a"]));
		expect(await tryAll((route) => globalThis[KEY].b(route))).toEqual(expected(false));
	});

	it("refuses a's closure run by the host where a is denied", async () => {
		await build(capabilityRules(["m.b"], ["m.a"]));
		expect(await tryAll((route) => globalThis[KEY].a(route))).toEqual(expected(true));
	});
});
