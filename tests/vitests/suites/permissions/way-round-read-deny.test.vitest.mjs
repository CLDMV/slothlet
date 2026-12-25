/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/way-round-read-deny.test.vitest.mjs
 *	@Date: 2026-12-25T08:21:40-08:00 (1798215700)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-25T08:21:40-08:00 (1798215700)
 *	-----
 *	@Copyright: Copyright (c) 2013-2026 Catalyzed Motivation Inc. All rights reserved.
 *
 */

/**
 * @fileoverview A read deny on a member that leads back to its own object (#2180) is held as on any other object member:
 * the data beneath it is refused, its functions are decided by the call rules on their own paths, and only a reader such
 * a rule names sees the member as another value than the object.
 *
 * @description
 * Fixture `api_test_2180_way_round_read_deny`: `things.x` holds `conn` (with `conn.self === conn`, `conn.child.parent ===
 * conn` and an ordinary sibling `conn.other`), a class instance, an array and a function that hold themselves, and a
 * sealed, a frozen and a non-extensible object doing the same, each beside one that does not; `things.y` receives
 * values; `things.z` is a file whose default export holds itself. `reader` looks at them through `self`.
 *
 * Each expected answer is either stated outright or is the answer the ordinary sibling gives to the same ask. The rows
 * run in eager and lazy mode, in the async and live runtime, outside a run and in a full, a nested and a partial run.
 *
 * @module tests/vitests/suites/permissions/way-round-read-deny
 */

import { describe, it, expect, afterEach } from "vitest";
import { resolve } from "node:path";
import slothlet from "@cldmv/slothlet";

const BASE = resolve("api_tests/api_test_2180_way_round_read_deny/api");
const RUNTIMES = ["async", "live"];
const MODES = ["eager", "lazy"].flatMap((mode) => RUNTIMES.map((runtime) => ({ mode, runtime })));
const CONFIGS = MODES.flatMap((config) => ["outside", "full", "nested", "partial"].map((context) => ({ ...config, context })));

/** What is refused. */
const D = "PERMISSION_DENIED";

const C = "x.conn";
const S = "x.conn.self";
const O = "x.conn.other";

const deny = (target) => ({ caller: "reader.**", target: `things.${target}`, effect: "deny" });
const allow = (target) => ({ caller: "reader.**", target: `things.${target}`, effect: "allow" });
const on = (rules, policy = "allow") => ({ mode: "on", policy, rules });

/** The deny on the way round, and the same one on the ordinary sibling. */
const BOTH = on([deny("x.conn.self:read"), deny("x.conn.other:read")]);
/** A policy that refuses every read, with calls allowed. */
const CALLS = on([{ caller: "reader.**", target: "things.**:call", effect: "allow" }], "deny");

const WAYS = [
	"direct",
	"later",
	"then",
	"timer",
	"returned",
	"closure",
	"callback",
	"callbackGetter",
	"getter",
	"call",
	"apply",
	"bind",
	"afterAwait"
];
const SHAPES = ["keys", "json", "in", "hasOwn", "descriptor", "inspect", "clone", "spread", "childData", "childCall", "childKeys"];
const CHANGES = ["set", "define", "remove", "setter", "prototype", "close", "nested"];

/**
 * Boot the fixture.
 * @param {object} permissions - The permissions.
 * @param {string} mode - The mode.
 * @param {string} runtime - The runtime.
 * @param {boolean} [loaded=true] - Whether to load every folder before answering.
 * @returns {Promise<object>} The api.
 */
async function boot(permissions, mode, runtime, loaded = true) {
	const api = await slothlet({ base: BASE, mode, runtime, silent: true, permissions });
	if (loaded) {
		await api.things.x;
		await api.things.y;
		await api.things.z;
		await api.things.x.conn;
		await api.reader;
	}
	return api;
}

describe.each(CONFIGS)("a read deny on a member that leads back ($mode, $runtime, $context)", ({ mode, runtime, context }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	/**
	 * Boot with a set of rules, shutting down what an earlier boot of the row left.
	 * @param {object} permissions - The permissions.
	 * @returns {Promise<void>} Resolves once booted.
	 */
	async function start(permissions) {
		await api?.shutdown?.();
		api = await boot(permissions, mode, runtime);
	}

	/**
	 * Ask the reader, in the row's context.
	 * @param {string} name - The reader's function.
	 * @param {...*} args - Its arguments.
	 * @returns {Promise<*>} The answer.
	 */
	async function ask(name, ...args) {
		const run = () => api.reader[name](...args);
		const scope = (isolation, fn) => api.slothlet.context.scope({ context: {}, isolation, fn });
		if (context === "outside") return await run();
		if (context === "nested") return await scope("full", () => scope("full", run));
		return await scope(context, run);
	}

	/**
	 * Expect each ask to answer what it is stated to.
	 * @param {Array<Array<*>>} rows - `[expected, name, ...args]`.
	 * @returns {Promise<void>} Resolves once each was asked.
	 */
	async function answers(rows) {
		for (const [expected, name, ...args] of rows) expect([name, ...args, await ask(name, ...args)]).toEqual([name, ...args, expected]);
	}

	/**
	 * Expect each ask of the way round to answer what the same ask of the sibling does.
	 * @param {string} name - The reader's function.
	 * @param {string[]} kinds - What to ask.
	 * @param {string} way - The way round.
	 * @param {string} sibling - The sibling.
	 * @returns {Promise<void>} Resolves once each was asked.
	 */
	async function alike(name, kinds, way, sibling) {
		for (const kind of kinds) expect([kind, await ask(name, kind, way)]).toEqual([kind, await ask(name, kind, sibling)]);
	}

	it("refuses the data beneath the member and leaves the object's own path readable", async () => {
		await start(BOTH);
		await answers([
			["s", "get", `${C}.secret`],
			[D, "get", `${S}.secret`],
			[D, "get", `${S}.self.secret`],
			[D, "get", `${S}.self.self.secret`],
			["s", "get", `${C}.child.parent.secret`],
			[D, "get", `${C}.child.parent.self.secret`],
			[D, "get", `${S}.child.parent.secret`],
			["opened", "call", S, "open"],
			[D, "destructured", C, "self"],
			[D, "described", C, "self"],
			[true, "describedSame", C, "self"]
		]);
	});

	it("answers the member as another value than the object, and as the same value each time", async () => {
		await start(BOTH);
		await answers([
			[false, "same", S, C],
			[true, "same", S, S],
			[true, "same", `${S}.self`, S],
			[true, "laps", C, "self", 1000]
		]);
	});

	it("holds `this` of a method to the path it was called through", async () => {
		await start(BOTH);
		for (const way of WAYS) await answers([[D, "thisWay", way, S]]);
		await alike("thisWay", WAYS, S, O);
	});

	it("lists, describes, prints and copies the member as the sibling is", async () => {
		await start(BOTH);
		await alike("shape", SHAPES, S, O);
		await answers([
			[false, "shape", "hasOwn", S],
			["none", "shape", "descriptor", S],
			[false, "shape", "inspect", S],
			[D, "shape", "childData", S]
		]);
		expect(await ask("lists", C, "self")).toBe(await ask("lists", C, "other"));
		expect(await ask("has", S, "secret")).toBe(await ask("has", O, "secret"));
	});

	it("holds a value handed to other code as the sibling is", async () => {
		await start(BOTH);
		const kinds = ["now", "later", "who", "returned", "same", "peek", "run", "inherited", "mapKey"];
		await alike("hand", kinds, S, O);
		await answers([
			[D, "hand", "now", S],
			[D, "hand", "later", S],
			[D, "hand", "peek", S],
			[1, "hand", "mapKey", S],
			[false, "isCalled", S],
			[false, "otherIsConn", S]
		]);
	});

	it("decides the data and the functions the same way under a policy that refuses reads", async () => {
		await start(CALLS);
		await answers([
			[D, "thisWay", "direct", C],
			[D, "get", `${S}.secret`],
			["opened", "call", S, "open"],
			[D, "get", "x.arr.2.0"],
			["called", "invoke", "x.fn.self"],
			[D, "get", "x.fn.self.secret"]
		]);
		await alike("thisWay", WAYS, S, O);
		await alike("shape", SHAPES, S, O);
		expect(await ask("thisWay", "direct", "x.kept.self")).toBe(await ask("thisWay", "direct", "x.kept"));
		expect(await ask("thisWay", "getter", "x.kept.self")).toBe(await ask("thisWay", "getter", "x.kept"));
	});

	it("decides a path named beneath the member", async () => {
		await start(on([deny("x.conn.self.secret:read"), deny("x.conn.other.secret:read")]));
		await answers([
			[D, "get", `${S}.secret`],
			["p", "get", `${S}.public`],
			[D, "get", `${S}.self.secret`],
			["s", "get", `${C}.secret`]
		]);
		await alike("thisWay", WAYS, S, O);
		await alike("shape", SHAPES, S, O);
	});

	it("decides a deny on the members beneath the member, one level or all", async () => {
		await start(on([deny("x.conn.self.*:read"), deny("x.conn.other.*:read")]));
		await answers([[D, "get", `${S}.secret`]]);
		expect(await ask("get", `${S}.child.v`)).toBe(await ask("get", `${O}.child.v`));
		await start(on([deny("x.conn.self.**:read"), deny("x.conn.other.**:read")]));
		await answers([
			[D, "get", `${S}.secret`],
			[D, "get", `${S}.child.v`],
			["opened", "call", S, "open"]
		]);
		await alike("shape", SHAPES, S, O);
	});

	it("reads what an allow beneath the member grants", async () => {
		await start(
			on([deny("x.conn.self:read"), allow("x.conn.self.public:read"), deny("x.conn.other:read"), allow("x.conn.other.public:read")])
		);
		await answers([
			["p", "get", `${S}.public`],
			[D, "get", `${S}.secret`],
			["p", "get", `${S}.self.public`]
		]);
		await alike("shape", SHAPES, S, O);
	});

	it("holds a deny on the object's own path through the way round", async () => {
		await start(on([deny("x.conn.secret:read")]));
		await answers([
			[D, "get", `${S}.secret`],
			["p", "get", `${S}.public`],
			[D, "get", `${S}.self.secret`],
			[D, "get", `${C}.child.parent.secret`]
		]);
		expect(await ask("thisWay", "direct", S)).toBe(await ask("thisWay", "direct", C));
	});

	it("decides a deny naming a longer way round on that way", async () => {
		await start(on([deny("x.conn.child.parent.secret:read")]));
		await answers([
			[D, "get", `${C}.child.parent.secret`],
			["p", "get", `${C}.child.parent.public`],
			["s", "get", `${S}.secret`],
			["s", "get", `${C}.secret`],
			[D, "get", `${C}.child.parent.child.parent.secret`],
			[D, "get", `${S}.child.parent.secret`]
		]);
	});

	it("matches a second time round against the first", async () => {
		await start(on([deny("x.conn.self.self.secret:read")]));
		await answers([
			["s", "get", `${S}.secret`],
			["s", "get", `${S}.self.secret`]
		]);
	});

	it("decides a call by the function's own path", async () => {
		await start(on([deny("x.conn.self:read"), deny("x.conn.open:call")]));
		await answers([
			[D, "call", C, "open"],
			[D, "call", S, "open"]
		]);
		await start(on([deny("x.conn.self.open:call")]));
		await answers([
			["opened", "call", C, "open"],
			["opened", "call", S, "open"]
		]);
	});

	it("refuses a write through the member that a write deny on it refuses", async () => {
		const rules = on([allow("**:write"), deny("x.conn.self:write"), deny("x.conn.other:write")]);
		for (const kind of CHANGES) {
			await start(rules);
			const sibling = await ask("change", kind, O);
			await start(rules);
			expect([kind, await ask("change", kind, S)]).toEqual([kind, sibling]);
		}
		await start(rules);
		await answers([["ok", "change", "set", C]]);
	});

	it("refuses a write through the member that the reader may not read", async () => {
		const rules = on([allow("**:write"), deny("x.conn.self:read"), deny("x.conn.other:read")]);
		for (const kind of ["set", "remove"]) {
			await start(rules);
			await answers([[D, "change", kind, S]]);
			await start(rules);
			expect(await ask("change", kind, O)).toBe(D);
		}
		await start(rules);
		await answers([[D, "writeThenRead", S, C, "z"]]);
		await start(rules);
		await answers([[D, "writeThenRead", C, S, "y"]]);
	});

	it("holds a class instance, an array, a function and a file's export that hold themselves", async () => {
		const denied = ["kept.self", "arr.2", "fn.self", "kept.other", "arr.3", "fn.other"];
		await start(on(denied.map((path) => deny(`x.${path}:read`))));
		await answers([
			[D, "get", "x.kept.self.secret"],
			["s", "get", "x.kept.secret"],
			[D, "get", "x.kept.self.self.secret"],
			[1, "get", "x.arr.0"],
			[4, "get", "x.arr.2.length"],
			[true, "isArray", "x.arr.2"],
			["s", "get", "x.fn.secret"],
			["called", "invoke", "x.fn.self"],
			["function", "type", "x.fn.self"],
			[true, "names", "x.fn", "self"]
		]);
		for (const way of ["direct", "getter"])
			expect(await ask("thisWay", way, "x.kept.self")).toBe(await ask("thisWay", way, "x.kept.other"));
		expect(await ask("lists", "x.kept.self", "secret")).toBe(await ask("lists", "x.kept.other", "secret"));
		expect(await ask("get", "x.arr.2.0")).toBe(await ask("get", "x.arr.3.0"));
		expect(await ask("get", "x.arr.2.2.0")).toBe(await ask("get", "x.arr.3.2.0"));
		expect(await ask("mapped", "x.arr.2")).toBe(await ask("mapped", "x.arr.3"));
		expect(await ask("get", "x.fn.self.secret")).toBe(await ask("get", "x.fn.other.secret"));

		await start(on(denied.map((path) => deny(`x.${path}.**:read`))));
		await answers([
			[D, "get", "x.kept.self.secret"],
			[D, "get", "x.arr.2.0"],
			[D, "get", "x.arr.2.2.0"],
			[D, "get", "x.fn.self.secret"],
			[D, "get", "x.fn.self.self.secret"],
			["called", "invoke", "x.fn.self"]
		]);

		await start(on(["z.self", "z.other", "z.in.up", "x.in.up"].map((path) => deny(`${path}:read`))));
		await answers([
			["s", "get", "z.secret"],
			[D, "get", "z.self.self.secret"],
			[D, "get", "z.in.up.secret"],
			["s", "thisWay", "direct", "z"],
			["opened", "call", "z.self", "open"],
			[false, "same", "z.self", "z"],
			[1, "get", "z.in.v"]
		]);
		expect(await ask("get", "z.self.secret")).toBe(await ask("get", "z.other.secret"));
		expect(await ask("thisWay", "direct", "z.self")).toBe(await ask("thisWay", "direct", "z.other"));
		expect(await ask("lists", "z.self", "secret")).toBe(await ask("lists", "z.other", "secret"));
	});

	it("keeps the members of a sealed or non-extensible object, and refuses a frozen member", async () => {
		const shapes = ["sealed", "frozen", "noext"];
		await start(on(shapes.flatMap((name) => [deny(`x.${name}.self:read`), deny(`x.${name}sib.secret:read`)])));
		for (const name of ["sealed", "noext"]) {
			const object = `x.${name}`;
			await answers([
				[D, "get", `${object}.self.secret`],
				["s", "get", `${object}.secret`],
				["opened", "call", object, "open"],
				["secret,open,other,self", "keys", object],
				["s", "get", `${object}.other.secret`],
				[false, "same", `${object}.self`, object],
				[D, "described", object, "self"],
				[name === "sealed", "isSealed", object],
				[D, "get", `${object}.self.self.secret`],
				[true, "has", object, "self"]
			]);
			expect(await ask("call", `${object}.self`, "open")).toBe(await ask("call", `${object}sib`, "open"));
		}
		await answers([
			[D, "get", "x.frozen.self.secret"],
			[D, "call", "x.frozen.self", "open"],
			[D, "keys", "x.frozen"],
			[D, "same", "x.frozen.self", "x.frozen"],
			[D, "described", "x.frozen", "self"],
			[D, "isSealed", "x.frozen"],
			[D, "get", "x.frozen.self.self.secret"]
		]);
		expect(await ask("get", "x.frozen.secret")).toBe(await ask("get", "x.frozensib.free"));
		expect(await ask("call", "x.frozen", "open")).toBe(await ask("call", "x.frozensib", "open"));
		expect(await ask("get", "x.frozen.other.secret")).toBe(await ask("get", "x.frozensib.other.secret"));
		expect(await ask("has", "x.frozen", "self")).toBe(await ask("has", "x.frozensib", "secret"));
	});

	it("changes nothing where no rule names a way round, or the rule names another caller", async () => {
		for (const rules of [[], [{ caller: "nobody.**", target: "things.x.conn.self:read", effect: "deny" }]]) {
			await start(on(rules));
			await answers([
				[true, "same", S, C],
				[true, "same", `${S}.self`, C],
				[true, "same", `${C}.child.parent`, C],
				["s", "get", `${S}.secret`],
				["s", "thisWay", "direct", S],
				["s", "thisWay", "getter", S],
				[1, "get", "x.arr.2.0"],
				["s", "get", "x.fn.self.secret"],
				["s", "get", "x.frozen.self.secret"]
			]);
		}
	});
});

describe.each(MODES.filter((config) => config.mode === "lazy"))("the first read of an unloaded folder ($runtime)", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	it("answers a read through the way round as a loaded folder does", async () => {
		for (const [expected, path] of [
			[D, `${S}.secret`],
			[D, `${S}.self.secret`],
			[D, `${C}.child.parent.self.secret`],
			["s", `${C}.child.parent.secret`]
		]) {
			await api?.shutdown?.();
			api = await boot(BOTH, mode, runtime, false);
			expect([path, await api.reader.get(path)]).toEqual([path, expected]);
		}
	});

	it.fails.each([
		["x.conn.secret:read", C],
		["x.conn.other:read", O],
		["x.conn.self:read", S]
	])("holds `this` of a method called first under a deny on %s (#2427)", async (target, path) => {
		api = await boot(on([deny(target)]), mode, runtime, false);
		expect(await api.reader.thisWay("direct", path)).toBe(D);
	});
});
