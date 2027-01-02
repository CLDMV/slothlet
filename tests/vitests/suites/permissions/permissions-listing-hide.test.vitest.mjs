/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/permissions-listing-hide.test.vitest.mjs
 *	@Date: 2026-12-26T10:16:04-08:00 (1798308964)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2027-01-01T09:46:16-08:00 (1798825576)
 *	-----
 *	@Copyright: Copyright (c) 2013-2027 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview What each way of listing shows under a deny: module data, the api root and the framework's namespace (#2454).
 * @description
 * Fixture `api_test_listing_hide`: `data` holds one member of every kind, `reader` lists and reads through `self`, `other` lists through a call of `reader`, and `closed` holds a frozen object.
 *
 * A denied data member is left out of the listings of what holds it, at any depth. Listed itself, a denied plain object or class instance is empty, while a denied array or built-in data object refuses. A denied function and a denied namespace still list by name. A rule on `slothlet` alone covers nothing beneath it. Under a deny on `slothlet.**` the members the built-in allows open stay listed and usable until each is denied by its exact path. The host's listings are whole, and with permissions off or disabled the rules change nothing.
 *
 * The host-assigned and closed-node cases a listing leaves members out of are pinned by #826 and #825 and not repeated here.
 * @module tests/vitests/suites/permissions/permissions-listing-hide
 */

import { describe, it, expect, afterEach } from "vitest";
import path from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = path.resolve("api_tests/api_test_listing_hide");

/** The kinds the per-kind run denies, everything but `nested` (only its children are denied) and the namespaces. */
const DENIED_KINDS = ["plain", "arr", "map", "set", "wmap", "wset", "date", "re", "u8", "fn", "inst"];

/** The control listing of the root, a namespace listing itself whatever the rules say. */
const CONTROL_KEYS_ROOT = ["closed", "data", "other", "reader", "slothlet", "shutdown", "destroy", "initialize"];

/** The control listing of `data`, one member per kind in export order. */
const CONTROL_KEYS_DATA = ["plain", "arr", "map", "set", "wmap", "wset", "date", "re", "u8", "fn", "inst", "nested"];

/** The control listing of `nested`. */
const CONTROL_KEYS_NESTED = ["plain", "arr", "open", "secret", "map", "set", "date", "u8"];

/** The control serialization of `data`: a `Map`, a `Set`, a `WeakMap`, a `WeakSet` and a `RegExp` serialize empty, a `Date` as its ISO string, a typed array as its index members. */
const CONTROL_JSON_DATA =
	'{"plain":{"a":1,"b":2,"secret":"plain-secret"},"arr":[1,2,3],"map":{},"set":{},"wmap":{},"wset":{},"date":"1970-01-01T00:00:00.000Z","re":{},"u8":{"0":9,"1":8,"2":7},"inst":{"v":"box"},"nested":{"plain":{"x":1},"arr":[4,5],"open":"visible","secret":"nested-secret","map":{},"set":{},"date":"1970-01-01T00:00:00.000Z","u8":{"0":1}}}';

/** The control serialization of `nested`. */
const CONTROL_JSON_NESTED =
	'{"plain":{"x":1},"arr":[4,5],"open":"visible","secret":"nested-secret","map":{},"set":{},"date":"1970-01-01T00:00:00.000Z","u8":{"0":1}}';

/** The control listing of the framework's namespace. */
const CONTROL_KEYS_SLOTHLET = [
	"i18n",
	"version",
	"instance",
	"types",
	"api",
	"sanitize",
	"same",
	"context",
	"hook",
	"metadata",
	"node",
	"owner",
	"caller",
	"materialize",
	"lifecycle",
	"event",
	"env",
	"versioning",
	"permissions"
];

/** The listing of the framework's namespace under `slothlet.**`: what the built-in allows open. */
const SLOTHLET_DENY_KEYS = ["same", "hook", "metadata", "node", "event"];

/**
 * Deny rules for `reader` covering every denied kind and its subtree.
 * @returns {object[]} The rules.
 */
function kindDenyRules() {
	const rules = [];
	for (const kind of DENIED_KINDS) {
		rules.push({ caller: "reader.**", target: `data.${kind}`, effect: "deny" });
		rules.push({ caller: "reader.**", target: `data.${kind}.**`, effect: "deny" });
	}
	// `nested` itself stays readable; only its object, array and built-in children are denied.
	for (const child of ["plain", "arr", "map", "set", "date", "u8"]) {
		rules.push({ caller: "reader.**", target: `data.nested.${child}`, effect: "deny" });
		rules.push({ caller: "reader.**", target: `data.nested.${child}.**`, effect: "deny" });
	}
	return rules;
}

/**
 * Builds the fixture's api under the given rules.
 * @param {object[]} rules - The permission rules.
 * @returns {Promise<object>} The api.
 */
async function build(rules) {
	return slothlet({ base: BASE, permissions: { policy: "allow", rules } });
}

/**
 * Asserts a value is a non-empty string, for the env-dependent rows.
 * @param {unknown} value - The value read.
 * @returns {void}
 */
function expectNonEmptyString(value) {
	expect(value).toBeTypeOf("string");
	expect(value.length).toBeGreaterThan(0);
}

describe("Permissions > listing hide under deny (#2454)", () => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	it("control: with no denies every kind lists and serializes", async () => {
		api = await build([]);
		expect(await api.reader.keysRoot()).toEqual(CONTROL_KEYS_ROOT);
		expect(await api.reader.keysData()).toEqual(CONTROL_KEYS_DATA);
		expect(await api.reader.keysNested()).toEqual(CONTROL_KEYS_NESTED);
		expect(await api.reader.jsonData()).toBe(CONTROL_JSON_DATA);
		expect(await api.reader.jsonNested()).toBe(CONTROL_JSON_NESTED);
		expect(await api.reader.keysSlothlet()).toEqual(CONTROL_KEYS_SLOTHLET);
		const parsed = JSON.parse(await api.reader.jsonSelf());
		expect(parsed.data).toEqual(JSON.parse(CONTROL_JSON_DATA));
	});

	it("deny per kind: every denied member hides from the listings, at any depth, and a denied function still lists by name", async () => {
		api = await build(kindDenyRules());
		// The namespace itself stays listed; every denied kind is gone; `fn` lists though denied; `nested` lists holding only its readable children.
		expect(await api.reader.keysRoot()).toEqual(CONTROL_KEYS_ROOT);
		expect(await api.reader.keysData()).toEqual(["fn", "nested"]);
		expect(await api.reader.keysNested()).toEqual(["open", "secret"]);
		expect(await api.reader.jsonData()).toBe('{"nested":{"open":"visible","secret":"nested-secret"}}');
		expect(await api.reader.jsonNested()).toBe('{"open":"visible","secret":"nested-secret"}');
		const parsed = JSON.parse(await api.reader.jsonSelf());
		expect(parsed.data).toEqual(JSON.parse('{"nested":{"open":"visible","secret":"nested-secret"}}'));
		// The framework namespace is untouched by data rules.
		expect(await api.reader.keysSlothlet()).toEqual(CONTROL_KEYS_SLOTHLET);
		expectNonEmptyString(await api.reader.readSlothletEnv());
		expectNonEmptyString(await api.reader.readSlothletVersion());
	});

	it("deny slothlet and slothlet.**: reads are refused, the denied members hide, and the namespace itself still lists", async () => {
		api = await build([
			{ caller: "reader.**", target: "slothlet", effect: "deny" },
			{ caller: "reader.**", target: "slothlet.**", effect: "deny" }
		]);
		expect(await api.reader.keysRoot()).toEqual(CONTROL_KEYS_ROOT);
		expect(await api.reader.keysSlothlet()).toEqual(SLOTHLET_DENY_KEYS);
		const parsed = JSON.parse(await api.reader.jsonSelf());
		expect(parsed.slothlet).toEqual({ hook: {}, metadata: {}, event: {} });
		// Direct reads beneath the deny throw.
		expect(() => api.reader.readSlothletEnv()).toThrow(/PERMISSION_DENIED[\s\S]*'slothlet\.env'/);
		expect(() => api.reader.readSlothletVersion()).toThrow(/PERMISSION_DENIED[\s\S]*'slothlet\.version'/);
		// The env listing is refused, not filtered, as under a deny on one of its variables.
		expect(() => api.reader.keysEnv()).toThrow(/PERMISSION_DENIED/);
		expect(() => api.reader.jsonEnv()).toThrow(/PERMISSION_DENIED/);
		expect(() => api.reader.readEnvPath()).toThrow(/PERMISSION_DENIED/);
		expect(() => api.reader.readEnvHome()).toThrow(/PERMISSION_DENIED/);
		// The data namespace is untouched.
		expect(await api.reader.keysData()).toEqual(CONTROL_KEYS_DATA);
		expect(await api.reader.keysNested()).toEqual(CONTROL_KEYS_NESTED);
	});

	it("deny data.**: the data namespace lists itself empty, holding only the denied function's name", async () => {
		api = await build([
			{ caller: "reader.**", target: "data", effect: "deny" },
			{ caller: "reader.**", target: "data.**", effect: "deny" }
		]);
		expect(await api.reader.keysRoot()).toEqual(CONTROL_KEYS_ROOT);
		expect(await api.reader.keysData()).toEqual(["fn"]);
		expect(await api.reader.keysNested()).toEqual([]);
		expect(await api.reader.jsonData()).toBe("{}");
		expect(await api.reader.jsonNested()).toBe("{}");
		const parsed = JSON.parse(await api.reader.jsonSelf());
		expect(parsed.data).toEqual({});
		// The framework namespace is untouched.
		expect(await api.reader.keysSlothlet()).toEqual(CONTROL_KEYS_SLOTHLET);
	});

	it("deny data alone: a rule on a namespace's exact path leaves its members listed and readable", async () => {
		api = await build([{ caller: "reader.**", target: "data", effect: "deny" }]);
		expect(await api.reader.keysRoot()).toEqual(CONTROL_KEYS_ROOT);
		expect(await api.reader.keysData()).toEqual(CONTROL_KEYS_DATA);
		expect(await api.reader.jsonData()).toBe(CONTROL_JSON_DATA);
		expect(await api.reader.jsonPlain()).toBe('{"a":1,"b":2,"secret":"plain-secret"}');
	});

	it("deny env variables: listing env is refused with the denied variable named, not filtered, while the readable ones still read", async () => {
		api = await build([
			{ caller: "reader.**", target: "slothlet.env.PATH", effect: "deny" },
			{ caller: "reader.**", target: "slothlet.env.HOSTNAME", effect: "deny" }
		]);
		// Which of the two variables the listing hits first follows the environment's own order.
		expect(() => api.reader.keysEnv()).toThrow(/PERMISSION_DENIED[\s\S]*slothlet\.env\.(PATH|HOSTNAME)/);
		expect(() => api.reader.jsonEnv()).toThrow(/PERMISSION_DENIED[\s\S]*slothlet\.env\.(PATH|HOSTNAME)/);
		expect(() => api.reader.readEnvPath()).toThrow(/PERMISSION_DENIED[\s\S]*slothlet\.env\.PATH/);
		expectNonEmptyString(await api.reader.readEnvHome());
		expectNonEmptyString(await api.reader.readSlothletVersion());
		// The serialization of the root leaves the denied variables out silently, without throwing.
		const parsed = JSON.parse(await api.reader.jsonSelf());
		expect(parsed.slothlet.env).toBeTypeOf("object");
		expect(parsed.slothlet.env).not.toHaveProperty("PATH");
		expect(parsed.slothlet.env).not.toHaveProperty("HOSTNAME");
		expect(parsed.slothlet.env.HOME).toBeTypeOf("string");
		expect(await api.reader.keysSlothlet()).toEqual(CONTROL_KEYS_SLOTHLET);
		expect(await api.reader.keysData()).toEqual(CONTROL_KEYS_DATA);
	});

	it("deny a child of readable containers: the containers list holding only what is left, and these listings answer", async () => {
		api = await build([
			{ caller: "reader.**", target: "data.plain.secret", effect: "deny" },
			{ caller: "reader.**", target: "data.nested.secret", effect: "deny" }
		]);
		expect(await api.reader.keysPlain()).toEqual(["a", "b"]);
		expect(await api.reader.jsonPlain()).toBe('{"a":1,"b":2}');
		expect(await api.reader.keysNested()).toEqual(["plain", "arr", "open", "map", "set", "date", "u8"]);
		const rest = '{"plain":{"x":1},"arr":[4,5],"open":"visible","map":{},"set":{},"date":"1970-01-01T00:00:00.000Z","u8":{"0":1}}';
		expect(await api.reader.jsonNested()).toBe(rest);
		// Every container still lists itself; only the denied children are gone.
		expect(await api.reader.keysData()).toEqual(CONTROL_KEYS_DATA);
		const parsed = JSON.parse(await api.reader.jsonSelf());
		expect(parsed.data.plain).toEqual({ a: 1, b: 2 });
		expect(parsed.data.nested).toEqual(JSON.parse(rest));
		expectNonEmptyString(await api.reader.readSlothletVersion());
	});
});

/** The configurations each direction runs under. */
const CONFIGS = ["eager", "lazy"].flatMap((mode) => ["async", "live"].map((runtime) => ({ name: `${mode}/${runtime}`, mode, runtime })));

/** Exact-path denies on data members at two depths, and the framework namespace's subtree. */
const DIRECTION_RULES = [
	"data.plain",
	"data.map",
	"data.fn",
	"data.nested.secret",
	"data.nested.map",
	"data.nested.set",
	"data.nested.date",
	"data.nested.u8",
	"slothlet.**"
].map((target) => ({ caller: "reader.**", target, effect: "deny" }));

/** The names `in` and descriptors are asked about, per path. */
const NAMES = {
	"": ["data", "slothlet"],
	data: ["plain", "map", "fn", "nested"],
	"data.nested": ["plain", "map", "secret"],
	slothlet: ["env", "same"]
};

/** The operations answering a list of names. */
const LISTINGS = ["keys", "forin", "ownKeys", "spread", "entries"];

/** `data` as the module lists it under `DIRECTION_RULES`. */
const DIRECTION_KEYS_DATA = CONTROL_KEYS_DATA.filter((key) => key !== "plain" && key !== "map");

/** `data.nested` as the module lists it under `DIRECTION_RULES`. */
const DIRECTION_KEYS_NESTED = ["plain", "arr", "open"];

/** `data.nested` as the module serializes it under `DIRECTION_RULES`. */
const DIRECTION_JSON_NESTED = '{"plain":{"x":1},"arr":[4,5],"open":"visible"}';

/** `data` as the module serializes it under `DIRECTION_RULES`. */
const DIRECTION_JSON_DATA = `{"arr":[1,2,3],"set":{},"wmap":{},"wset":{},"date":"1970-01-01T00:00:00.000Z","re":{},"u8":{"0":9,"1":8,"2":7},"inst":{"v":"box"},"nested":${DIRECTION_JSON_NESTED}}`;

/**
 * The ways the listing reaches the reading module.
 * @param {object} api - The api.
 * @returns {Record<string, Function>} Each route, taking a path, an operation and names.
 */
function routes(api) {
	return {
		module: (...args) => api.reader.op(...args),
		otherModule: (...args) => api.other.via(...args),
		fullRun: (...args) => api.slothlet.context.run({ user: "u" }, async () => api.reader.op(...args)),
		runSelf: (...args) => api.slothlet.context.run.self({ user: "u" }, async (view) => view.reader.op(...args)),
		// The write gives the run a tree of its own before anything is listed.
		ownTreeRun: (...args) =>
			api.slothlet.context.run.self({ user: "u" }, async (view) => {
				view.data.nested.open = "changed";
				return view.reader.op(...args);
			}),
		partialRun: (...args) => api.slothlet.context.scope({ context: {}, isolation: "partial", fn: async () => api.reader.op(...args) })
	};
}

/**
 * The host's own answer of one operation.
 * @param {object} api - The api.
 * @param {string} at - Dotted path under `api`, empty for `api`.
 * @param {string} name - The operation.
 * @returns {unknown} The answer.
 */
function hostAnswer(api, at, name) {
	const target = at === "" ? api : at.split(".").reduce((o, key) => o[key], api);
	if (name === "keys") return Object.keys(target);
	if (name === "ownKeys") return Reflect.ownKeys(target).map(String);
	if (name === "spread") return Object.keys({ ...target });
	if (name === "entries") return Object.entries(target).map(([key]) => key);
	if (name === "json") return JSON.stringify(target);
	if (name === "has") return NAMES[at].filter((key) => key in target);
	if (name === "desc") return NAMES[at].filter((key) => Object.getOwnPropertyDescriptor(target, key) !== undefined);
	const keys = [];
	for (const key in target) keys.push(key);
	return keys;
}

describe.each(CONFIGS)("Permissions > listing hide, every direction (#2454) > $name", ({ mode, runtime }) => {
	const apis = [];

	afterEach(async () => {
		for (const api of apis.splice(0)) await api.shutdown();
	});

	/**
	 * Builds the fixture's api and loads what the rows list.
	 * @param {object[]} rules - The permission rules.
	 * @param {object} [permissions] - Further permission options.
	 * @returns {Promise<object>} The api.
	 */
	async function boot(rules, permissions = {}) {
		const api = await slothlet({ base: BASE, mode, runtime, permissions: { policy: "allow", rules, ...permissions } });
		apis.push(api);
		await api.data.fn();
		await api.reader.op("data", "keys");
		await api.other.via("data", "keys");
		return api;
	}

	it("a module, a call through another module and each kind of run list the same", async () => {
		const api = await boot(DIRECTION_RULES);
		for (const [route, list] of Object.entries(routes(api))) {
			const answer = (at, name) => list(at, name, NAMES[at]);
			// A full run's `ownKeys` and descriptors of the framework namespace are not asked here.
			const fullRun = ["fullRun", "runSelf", "ownTreeRun"].includes(route);
			// The run with its own tree lists what it wrote.
			const written = (json) => (route === "ownTreeRun" ? json.replace('"open":"visible"', '"open":"changed"') : json);
			for (const name of LISTINGS) {
				expect(await answer("", name), `${route} self ${name}`).toEqual(CONTROL_KEYS_ROOT);
				expect(await answer("data", name), `${route} data ${name}`).toEqual(DIRECTION_KEYS_DATA);
				expect(await answer("data.nested", name), `${route} nested ${name}`).toEqual(DIRECTION_KEYS_NESTED);
				if (name === "ownKeys" && fullRun) continue;
				expect(await answer("slothlet", name), `${route} slothlet ${name}`).toEqual(SLOTHLET_DENY_KEYS);
			}
			expect(await answer("data", "json"), route).toBe(written(DIRECTION_JSON_DATA));
			expect(await answer("data.nested", "json"), route).toBe(written(DIRECTION_JSON_NESTED));
			const parsed = JSON.parse(await answer("", "json"));
			expect(parsed.data, route).toEqual(JSON.parse(written(DIRECTION_JSON_DATA)));
			expect(parsed.slothlet, route).toEqual({ hook: {}, metadata: {}, event: {} });

			// `in` answers for a denied member as for any other; a denied primitive, `Map` or `Set` has no descriptor.
			for (const at of Object.keys(NAMES)) {
				if (at !== "slothlet") expect(await answer(at, "has"), `${route} ${at} in`).toEqual(NAMES[at]);
			}
			expect(await answer("", "desc"), route).toEqual(["data", "slothlet"]);
			expect(await answer("data", "desc"), route).toEqual(["plain", "fn", "nested"]);
			expect(await answer("data.nested", "desc"), route).toEqual(["plain"]);
			expect(await answer("slothlet", "has"), route).toEqual(["env", "same"]);
			if (!fullRun) {
				expect(await answer("slothlet", "desc"), route).toEqual(["env", "same"]);
			}

			const data = await answer("data", "inspect");
			expect(data, route).toContain("nested:");
			expect(data, route).not.toMatch(/\b(plain|map):/);
			const nested = await answer("data.nested", "inspect");
			expect(nested, route).toContain("open:");
			expect(nested, route).not.toMatch(/\b(secret|map|set|date|u8):/);
			const framework = await answer("slothlet", "inspect");
			expect(framework, route).toContain("same:");
			expect(framework, route).not.toMatch(/\b(env|version|instance|owner|api):/);
		}
	});

	it("a write through a run's view stays in the run", async () => {
		const api = await boot(DIRECTION_RULES);
		await routes(api).ownTreeRun("data.nested", "keys");
		expect(await api.reader.op("data.nested", "json")).toBe(DIRECTION_JSON_NESTED);
	});

	it("the host's listings are whole under the same rules", async () => {
		const control = await boot([]);
		const api = await boot(DIRECTION_RULES);
		for (const at of Object.keys(NAMES)) {
			// The framework namespace and the root serialize the instance's own id.
			const names = [...LISTINGS, "has", "desc", ...(at.startsWith("data") ? ["json"] : [])];
			for (const name of names) {
				expect(hostAnswer(api, at, name), `${at || "api"} ${name}`).toEqual(hostAnswer(control, at, name));
			}
		}
		expect(hostAnswer(api, "data", "keys")).toEqual(CONTROL_KEYS_DATA);
	});

	it.each(["off", "disabled"])("with permissions %s the rules change nothing a module lists", async (permissionMode) => {
		const control = await boot([], { mode: permissionMode });
		const api = await boot(DIRECTION_RULES, { mode: permissionMode });
		for (const at of Object.keys(NAMES)) {
			const names = [...LISTINGS, "has", "desc", ...(at.startsWith("data") ? ["json"] : [])];
			for (const name of names) {
				expect(await api.reader.op(at, name, NAMES[at]), `${at || "self"} ${name}`).toEqual(await control.reader.op(at, name, NAMES[at]));
			}
		}
		expect(await api.reader.op("data", "keys")).toEqual(CONTROL_KEYS_DATA);
		expect(await api.reader.op("data.nested", "keys")).toEqual(CONTROL_KEYS_NESTED);
		expect(await api.reader.op("slothlet", "keys")).toContain("env");
	});

	it("a denied plain object or class instance listed itself is empty", async () => {
		const api = await boot(["data.plain", "data.inst"].map((target) => ({ caller: "reader.**", target, effect: "deny" })));
		for (const at of ["data.plain", "data.inst"]) {
			for (const name of LISTINGS) expect(await api.reader.op(at, name), `${at} ${name}`).toEqual([]);
			expect(await api.reader.op(at, "json"), at).toBe("{}");
		}
		expect(await api.reader.op("data.plain", "inspect")).toBe("{}");
		expect(await api.reader.op("data.inst", "inspect")).toBe("Box {}");
	});

	it("a denied array or built-in data object listed itself is refused", async () => {
		const kinds = ["arr", "map", "set", "wmap", "wset", "date", "re", "u8"];
		const api = await boot(kinds.map((kind) => ({ caller: "reader.**", target: `data.${kind}`, effect: "deny" })));
		for (const kind of kinds) {
			for (const name of ["keys", "forin", "spread", "entries", "json"]) {
				expect(await api.reader.op(`data.${kind}`, name), `${kind} ${name}`).toBe("THROWS PERMISSION_DENIED");
			}
			expect(await api.reader.op(`data.${kind}`, "ownKeys"), kind).toEqual(kind === "arr" ? ["length"] : "THROWS PERMISSION_DENIED");
			expect(await api.reader.op(`data.${kind}`, "inspect"), kind).toEqual(kind === "arr" ? "[]" : "THROWS PERMISSION_DENIED");
		}
	});

	it("a denied array element leaves the array's keys and is null in every serialization that holds it", async () => {
		const api = await boot([{ caller: "reader.**", target: "data.arr.1", effect: "deny" }]);
		expect(await api.reader.op("data.arr", "keys")).toEqual(["0", "2"]);
		expect(JSON.parse(await api.reader.op("data.arr", "json"))).toEqual([1, null, 3]);
		expect(JSON.parse(await api.reader.op("data", "json")).arr).toEqual([1, null, 3]);
		expect(JSON.parse(await api.reader.op("", "json")).data.arr).toEqual([1, null, 3]);
	});

	it("a frozen object or node holding a refused value refuses its listing", async () => {
		const api = await boot(
			["closed.frozen.secret", "data.plain.secret"].map((target) => ({ caller: "reader.**", target, effect: "deny" }))
		);
		Object.freeze(api.data.plain);
		for (const at of ["closed.frozen", "data.plain"]) {
			expect(await api.reader.op(at, "keys"), at).toBe("THROWS PERMISSION_DENIED");
			expect(await api.reader.op(at, "forin"), at).toBe("THROWS PERMISSION_DENIED");
		}
	});

	it("a rule on slothlet alone covers nothing beneath it", async () => {
		const control = await boot([]);
		const api = await boot([{ caller: "reader.**", target: "slothlet", effect: "deny" }]);
		expect(await api.reader.op("slothlet", "keys")).toEqual(CONTROL_KEYS_SLOTHLET);
		expect(await api.reader.uses()).toEqual(await control.reader.uses());
		expectNonEmptyString(await api.reader.readSlothletVersion());
		expectNonEmptyString(await api.reader.readEnvPath());
	});

	it("a deny on slothlet.** alone leaves what the built-in allows open listed and usable", async () => {
		const control = await boot([]);
		const api = await boot([{ caller: "reader.**", target: "slothlet.**", effect: "deny" }]);
		expect(await api.reader.op("slothlet", "keys")).toEqual(SLOTHLET_DENY_KEYS);
		const uses = await control.reader.uses();
		expect(Object.values(uses).filter((value) => String(value).startsWith("THROWS"))).toEqual([]);
		expect(await api.reader.uses()).toEqual(uses);
		expect(await api.reader.op("slothlet.hook", "keys")).toEqual(["on", "list"]);
		expect(await api.reader.op("slothlet.metadata", "keys")).toEqual(["self", "caller"]);
		expect(await api.reader.op("slothlet.event", "keys")).toEqual(["on", "once", "off", "emit"]);
		for (const name of ["readSlothletVersion", "readEnvPath", "keysEnv"]) {
			await expect(async () => await api.reader[name](), name).rejects.toThrow(/PERMISSION_DENIED/);
		}
	});

	it("an exact deny closes each built-in allow, the three namespaces staying listed empty", async () => {
		const closed = [
			"same",
			"node",
			"metadata.caller",
			"metadata.self",
			"hook.list",
			"hook.on",
			"event.on",
			"event.once",
			"event.off",
			"event.emit"
		];
		const api = await boot(["**", ...closed].map((target) => ({ caller: "reader.**", target: `slothlet.${target}`, effect: "deny" })));
		expect(await api.reader.op("slothlet", "keys")).toEqual(["hook", "metadata", "event"]);
		for (const at of ["slothlet.hook", "slothlet.metadata", "slothlet.event"]) {
			expect(await api.reader.op(at, "keys"), at).toEqual([]);
		}
		for (const [name, value] of Object.entries(await api.reader.uses())) {
			expect(value, name).toBe("THROWS PERMISSION_DENIED");
		}
	});
});
