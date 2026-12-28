/**
 *
 *	@Project: @cldmv/slothlet
 *	@Filename: tests/vitests/suites/permissions/way-round-read-deny.test.vitest.mjs
 *	@Date: 2026-12-25T08:21:40-08:00 (1798215700)
 *	@Author: Nate Corcoran <CLDMV>
 *	@Email: <Shinrai@users.noreply.github.com>
 *	-----
 *	@Last modified by: Nate Corcoran <CLDMV> (Shinrai@users.noreply.github.com)
 *	@Last modified time: 2026-12-27T18:17:34-08:00 (1798424254)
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
 * values; `things.z` is a file whose default export holds itself; `things.w` and `things.whole` hold each shape of a member
 * leading back beside an ordinary one. `reader` looks at them through `self`.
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
		await api.things.w;
		await api.things.whole;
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
		return await within(() => api.reader[name](...args));
	}

	/**
	 * Run something in the row's context.
	 * @param {function(): Promise<*>} run - What to run.
	 * @returns {Promise<*>} What it answered.
	 */
	async function within(run) {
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
		// Such a policy names no one: the member is the object itself, which has no JSON.
		await answers([[true, "same", S, C]]);
		await alike(
			"shape",
			SHAPES.filter((kind) => kind !== "json"),
			S,
			O
		);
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

	it("decides a deny on a name the object's own path lets a shallower allow cover", async () => {
		// The allow covers one segment beneath the object, so it wins at the object's own path and loses beneath the
		// member: the deny on the name must refuse there whatever order the rules stand in, and with a condition on it.
		const ordered = (flip) => (flip ? [allow("x.conn.*:read"), deny("**.secret:read")] : [deny("**.secret:read"), allow("x.conn.*:read")]);
		const expected = [
			["s", "get", `${C}.secret`],
			[D, "get", `${O}.secret`],
			[D, "get", `${S}.secret`],
			[D, "get", `${S}.self.secret`],
			[D, "get", `${C}.child.parent.secret`]
		];
		await start(on(ordered(false)));
		await answers(expected);
		// The refused name is left out of the member's listing, and its descriptor answers as the refused sibling's does.
		expect(await ask("shape", "hasOwn", S)).toBe(await ask("shape", "hasOwn", O));
		expect(await ask("shape", "descriptor", S)).toBe(await ask("shape", "descriptor", O));
		expect(await ask("member", S, "secret")).toBe(await ask("member", O, "secret"));
		expect(await ask("shape", "keys", S)).not.toContain("secret");
		await start(on(ordered(true)));
		await answers(expected);
		await start(on([{ ...deny("**.secret:read"), condition: () => true }, allow("x.conn.*:read")]));
		await answers(expected);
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
			await answers([["opened", "call", `${object}.self`, "open"]]);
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

	it("changes nothing under rules that refuse nothing at the way round they allow at the object's own path", async () => {
		for (const rules of [
			[{ caller: "reader.**", target: "**:write", effect: "deny" }],
			[deny("**:write")],
			[deny("**.password:read")],
			[deny("**:read"), allow("x.**:read")]
		]) {
			await start(on(rules));
			await answers([
				[true, "same", S, C],
				[true, "same", `${C}.child.parent`, C],
				["s", "get", `${S}.secret`],
				["secret,open,other,self", "keys", "x.frozen"],
				["s", "get", "x.frozen.self.secret"],
				[true, "isSealed", "x.frozen"]
			]);
		}
	});

	it("answers a frozen object that holds itself under rules that refuse no read of it", async () => {
		for (const rules of [[{ caller: "reader.**", target: "**:write", effect: "deny" }], [deny("**.password:read")]]) {
			await start(on(rules));
			await answers([
				["s", "get", "x.frozen.self.secret"],
				["secret,open,other,self", "keys", "x.frozen"],
				["s", "get", "x.frozen.secret"],
				["opened", "call", "x.frozen", "open"]
			]);
		}
	});

	it("refuses a write beneath the member as beneath the sibling, on an object that can still be changed", async () => {
		await start(
			on([
				{ caller: "**", target: "**:write", effect: "allow" },
				...["x.conn", "x.sealed", "x.pinned"].flatMap((object) => ["self", "other"].map((key) => deny(`${object}.${key}.secret:write`)))
			])
		);
		for (const object of ["x.conn", "x.sealed", "x.pinned"]) {
			await answers([
				["s", "get", `${object}.self.secret`],
				["s", "get", `${object}.secret`]
			]);
			expect([object, await ask("change", "secret", `${object}.self`)]).toEqual([object, await ask("change", "secret", `${object}.other`)]);
			await answers([
				[D, "change", "secret", `${object}.self`],
				["s", "get", `${object}.secret`]
			]);
		}
	});

	it("refuses the reader a write only of what it may not read there", async () => {
		for (const object of ["x.conn", "x.pinned"]) {
			const denied = ["self", "other"].map((key) => ({ ...deny(`${object}.${key}.secret:read`), caller: "reader.**" }));
			for (const [expected, kind, path] of [
				[D, "secret", `${object}.self`],
				[D, "secret", `${object}.other`],
				["ok", "open", `${object}.self`],
				["ok", "open", `${object}.other`],
				["ok", "open", object],
				["ok", "secret", object]
			]) {
				await start(on([{ caller: "**", target: "**:write", effect: "allow" }, ...denied]));
				await answers([[expected, "change", kind, path]]);
			}
		}
	});

	it("reads and changes a closed object by the member as by its own path, but for what is refused there", async () => {
		for (const object of ["x.sealed", "x.noext"]) {
			const way = `${object}.self`;
			for (const [expected, kind, path, read] of [
				["w", "open", way, `${object}.open`],
				["w", "open", way, `${way}.open`],
				["w", "open", object, `${way}.open`],
				["w", "secret", object, `${object}.secret`],
				["s", "open", way, `${object}.secret`],
				[D, "open", way, `${way}.secret`],
				[D, "secret", object, `${way}.secret`],
				[D, "secret", way, `${object}.secret`]
			]) {
				await start(on([{ caller: "**", target: "**:write", effect: "allow" }, deny(`${way}.secret:read`)]));
				await answers([[expected, "changeThenGet", kind, path, read]]);
			}
		}
	});

	it("leaves what is refused by the member out of its JSON, however deep it lies", async () => {
		await start(on(["conn.self", "conn.other"].flatMap((path) => [deny(`x.${path}.child.v:read`), deny(`x.${path}.secret:read`)])));
		for (const path of ["child", ""]) {
			const at = (member) => ["x.conn", member, path].filter(Boolean).join(".");
			expect(await ask("shape", "json", at("self"))).toBe(await ask("shape", "json", at("other")));
		}
		await start(on([deny("x.turnfrozen.kid.up.fixed.w:read"), deny("x.turnfrozen.other.fixed.w:read")]));
		await answers([["{}", "shape", "json", "x.turnfrozen.kid.up.fixed"]]);
	});

	it("lets no way of looking at an object beneath the member show what is refused there", async () => {
		const objects = ["turnopen", "turnsealed", "turnfrozen"];
		await start(on(["kid.up", "other"].flatMap((way) => objects.map((name) => deny(`x.${name}.${way}.fixed.w:read`)))));
		const { clone, ...sibling } = await ask("looks", "x.turnopen.other.fixed");
		expect(clone).not.toContain("w");
		expect(sibling).toEqual({ json: "{}", keys: "", entries: "", values: "", spread: "", assign: "", inspect: "{}" });
		for (const name of objects) expect([name, await ask("looks", `x.${name}.kid.up.fixed`)]).toEqual([name, { ...sibling, clone }]);
		expect((await ask("looks", "x.turnopen.fixed")).entries).toBe("w,1");
	});

	it("holds a read to every path walked, whatever else the rules name", async () => {
		const both = [deny("x.conn.self.secret:read"), deny("x.conn.child.parent.public:read")];
		for (const rules of [both, [...both, deny("x.conn.self.child.v:read"), deny("x.conn.child.parent.unrelated:read")]]) {
			await start(on(rules));
			for (const way of [`${C}.child.parent.self`, `${S}.child.parent`])
				await answers([
					[D, "get", `${way}.secret`],
					[D, "get", `${way}.public`]
				]);
			await answers([
				["s", "get", `${C}.secret`],
				["p", "get", `${C}.public`],
				["s", "get", `${C}.child.parent.secret`],
				["p", "get", `${S}.public`]
			]);
		}
	});

	it("answers each reader by its own rules, whoever read a fixed member first", async () => {
		const objects = ["x.turnfrozen", "x.turnsealed", "x.turnopen"];
		const rule = (caller, target) => ({ caller, target: `things.${target}:read`, effect: "deny" });
		const rules = objects.flatMap((object) => [
			rule("reader.get", `${object}.kid.up.unrelated`),
			rule("reader.second", `${object}.kid.up.unrelated`),
			rule("reader.second", `${object}.kid.up.fixed.w`),
			rule("reader.second", `${object}.other.fixed.w`)
		]);
		const expected = { get: 1, second: D, third: 1 };
		for (const order of [
			["get", "second", "third"],
			["second", "get", "third"],
			["third", "second", "get"]
		]) {
			await start(on(rules));
			for (const object of objects)
				for (const name of order)
					await answers([
						[expected[name], name, `${object}.kid.up.fixed.w`],
						[expected[name], name, `${object}.other.fixed.w`]
					]);
		}
	});

	it("reads a member of a closed object whatever else of it is refused", async () => {
		for (const object of ["x.sealedsib", "x.frozensib", "x.noextsib"]) {
			await start(on([deny(`${object}.secret:read`)]));
			const reads = [
				["get", `${object}.free`],
				["call", `${object}.open`],
				["has", `${object}.secret`],
				["has", `${object}.none`],
				["get", `${object}.none`],
				["get", `${object}.other.secret`],
				["get", `${object}.secret`]
			];
			const read = ["s", "opened", true, false, "undef", "s", D];
			expect([object, await ask("turn", ...reads)]).toEqual([object, read]);
			// What tells of the object as a whole leaves the reads as they are, before it and after it.
			const whole = [["keys", object]];
			const around = await ask("turn", ...reads, ...whole, ...reads);
			expect([object, around.slice(0, read.length), around.slice(-read.length)]).toEqual([object, read, read]);
			expect([object, (await ask("turn", ...whole, ...reads)).slice(1)]).toEqual([object, read]);
		}
	});

	it("reads the other members of a frozen object that holds itself, for a reader refused what lies beneath that member", async () => {
		await start(on([{ ...deny("x.frozen.self:read"), condition: () => true }]));
		await answers([
			["s", "get", "x.frozen.secret"],
			["opened", "call", "x.frozen", "open"],
			["s", "get", "x.frozen.other.secret"],
			[D, "get", "x.frozen.self.secret"],
			[D, "keys", "x.frozen"]
		]);
	});

	it("answers two readers of a closed object each by its own rules, in one run and in either order", async () => {
		const named = (caller, target) => ({ caller: `reader.${caller}`, target: `things.${target}:read`, effect: "deny" });
		for (const object of ["x.sealedsib", "x.frozensib", "x.noextsib"]) {
			const steps = [
				["get", `${object}.secret`],
				["get", `${object}.free`]
			];
			const whole = [
				["keys", object],
				["frozen", object],
				["extensible", object],
				["get", `${object}.secret`]
			];
			const all = ["s", "s", "secret,free,open,other", object === "x.frozensib", false, "s"];
			await start(on([named("turn", `${object}.secret`)]));
			const first = () => api.reader.turn(...steps);
			const second = () => api.reader.secondTurn(...steps, ...whole);
			expect([object, await within(async () => [await first(), await second(), await first()])]).toEqual([
				object,
				[[D, "s"], all, [D, "s"]]
			]);
			expect([object, await within(async () => [await second(), await first(), await second()])]).toEqual([object, [all, [D, "s"], all]]);
			await start(on([named("turn", `${object}.secret`), named("secondTurn", `${object}.free`)]));
			const other = () => api.reader.secondTurn(...steps);
			expect([object, await within(async () => [await first(), await other(), await first()])]).toEqual([
				object,
				[
					[D, "s"],
					["s", D],
					[D, "s"]
				]
			]);
		}
	});

	it("decides each read of a closed object handed on for whoever makes it, also after another reader listed the object", async () => {
		const list = [["keys"], ["frozen"]];
		const read = [
			["get", "secret"],
			["get", "free"]
		];
		const told = [
			["describe", "secret"],
			["describe", "free"]
		];
		for (const object of ["x.sealedsib", "x.frozensib", "x.noextsib"]) {
			const isFrozen = object === "x.frozensib";
			const listed = ["secret,free,open,other", isFrozen];
			// A read-only member can't be described without its value, so its description is refused as the read is.
			const withheld = [isFrozen ? D : "undef", "s"];
			let met = true;
			await start(on([{ ...deny(`${object}.secret:read`), caller: "reader.heldTurn", condition: () => met }]));
			const allowed = (...steps) => api.reader.heldSecondTurn(...steps);
			const denied = (...steps) => api.reader.heldTurn(...steps);
			const given = await within(async () => {
				await api.reader.hold(object);
				return [await denied(...read), await allowed(...list, ...read, ...told), await denied(...read, ...told), await allowed(...read)];
			});
			expect([object, given]).toEqual([
				object,
				[
					[D, "s"],
					[...listed, "s", "s", "s", "s"],
					[D, "s", ...withheld],
					["s", "s"]
				]
			]);
			met = false;
			const later = await within(async () => {
				await api.reader.hold(object);
				const before = await denied(...list, ...read, ...told);
				met = true;
				return [before, await denied(...read, ...told)];
			});
			expect([object, later]).toEqual([
				object,
				[
					[...listed, "s", "s", "s", "s"],
					[D, "s", ...withheld]
				]
			]);
		}
	});

	it("reads a member of a closed object as the run started with it, however late it is read first", async () => {
		if (context !== "full" && context !== "nested") return;
		for (const rules of [[], [deny("x.sealedsib.secret:read"), deny("x.noextsib.secret:read")]]) {
			await start(on(rules));
			let begun;
			let changed;
			const started = new Promise((done) => (begun = done));
			const change = new Promise((done) => (changed = done));
			const run = within(async () => {
				begun();
				await change;
				return await api.reader.turn(
					["get", "x.sealedsib.free"],
					["get", "x.noextsib.free"],
					["has", "x.noextsib.free"],
					["get", "x.sealedsib.free"]
				);
			});
			await started;
			api.things.x.sealedsib.free = "later";
			delete api.things.x.noextsib.free;
			changed();
			expect(await run).toEqual(["s", "s", true, "s"]);
			expect(await api.reader.get("x.sealedsib.free")).toBe("later");
		}
	});

	it("holds what lies beneath the member to the path walked after the run closed the object", async () => {
		// Sealing or freezing the instance's own object asks for what the reader is refused of it.
		const closes = context === "full" || context === "nested" ? ["preventExtensions", "seal", "freeze"] : ["preventExtensions"];
		for (const close of closes) {
			await start(
				on([{ caller: "**", target: "**:write", effect: "allow" }, deny("x.conn.self.child.v:read"), deny("x.conn.self.secret:read")])
			);
			const reads = [
				["get", `${S}.child.v`],
				["get", `${S}.secret`],
				["get", `${S}.public`],
				["call", `${S}.child.go`],
				["get", `${C}.child.v`],
				["get", `${C}.secret`],
				["extensible", C],
				["extensible", S]
			];
			expect([close, await ask("turn", [close, C], ...reads)]).toEqual([close, ["ok", D, D, "p", "gone", 1, "s", false, false]]);
		}
		await start(on([{ caller: "**", target: "**:write", effect: "allow" }, deny("x.conn.self.child.v:read")]));
		const written = [
			["preventExtensions", C],
			["write", C],
			["get", `${S}.public`],
			["write", S],
			["get", `${C}.public`],
			["fix", S],
			["get", `${C}.public`],
			["get", `${S}.child.v`]
		];
		expect(await ask("turn", ...written)).toEqual(["ok", "ok", "pw", "ok", "pww", "ok", "q", D]);
	});

	it("closes the object by the member as by its own path, once nothing there is refused any more", async () => {
		if (context === "nested") return;
		let met = true;
		await start(
			on([
				{ caller: "**", target: "**:write", effect: "allow" },
				{ ...deny("x.conn.self.child.v:read"), condition: () => met }
			])
		);
		const [refused, closed, after] = await within(async () => {
			await api.reader.hold(S);
			const first = await api.reader.heldClose();
			met = false;
			const then = await api.reader.heldClose();
			met = true;
			return [first, then, await api.reader.turn(["extensible", C], ["get", `${C}.child.v`])];
		});
		expect([refused, closed, after]).toEqual([D, "ok", [false, 1]]);
	});

	it("is decided for the module that takes the step round, as for the sibling", async () => {
		const named = (caller, key, name) => ({ caller, target: `things.x.conn.${key}.${name}:read`, effect: "deny" });
		await start(BOTH);
		await answers([["s", "hand", "round", C]]);
		expect(await ask("hand", "round", C)).toBe(await ask("hand", "beside", C));
		for (const [expected, caller] of [
			[D, "things.y.**"],
			["s", "reader.**"]
		]) {
			await start(on(["self", "other"].flatMap((key) => [named(caller, key, "secret"), named("things.y.**", key, "unrelated")])));
			await answers([
				[expected, "hand", "round", C],
				[expected, "hand", "beside", C]
			]);
		}
	});

	it("refuses a member to the function a rule names, also after another function of the module listed the object (#2449)", async () => {
		if (context !== "full" && context !== "nested") return;
		for (const object of ["x.sealedsib", "x.frozensib", "x.noextsib"]) {
			await start(on([{ ...deny(`${object}.secret:read`), caller: "reader.heldRead" }]));
			const given = await within(async () => {
				await api.reader.hold(object);
				return [await api.reader.heldRead("secret"), await api.reader.heldSecondTurn(["keys"]), await api.reader.heldRead("secret")];
			});
			expect([object, given]).toEqual([object, [D, ["secret,free,open,other"], D]]);
		}
	});

	it("describes a member with nothing readable beneath it, on an object reached by the member, for its read is not refused", async () => {
		for (const object of ["x.sealed", "x.noext", "x.pinned"]) {
			await start(on([deny(`${object}.self.other.**:read`)]));
			await answers([
				["object", "member", `${object}.self`, "other"],
				["object", "get", `${object}.self.other`],
				[D, "get", `${object}.self.other.secret`]
			]);
		}
	});

	it("describes a member held fixed on an open object reached by the member as the sibling's is", async () => {
		await start(on(["self", "other"].map((key) => deny(`x.pinned.${key}.secret:read`))));
		expect(await ask("flags", "x.pinned.self", "self")).toBe(await ask("flags", "x.pinned.self", "other"));
		await answers([
			["object", "member", "x.pinned.self", "self"],
			["object", "member", "x.pinned.self", "other"]
		]);
	});

	it.each([
		["w.x", "me", "mesib"],
		["w.x.conn", "up", "upsib"],
		["w.deep.a", "root", "rootsib"],
		["w.inst", "self", "selfsib"],
		["w.fn", "self", "selfsib"],
		["whole", "me", "mesib"],
		["whole.sub", "up", "upsib"]
	])("answers %s.%s as the ordinary member beside it, under a read deny on each (#2332)", async (object, key, sibling) => {
		for (const wide of [[], [deny(`${object}.**:read`)]]) {
			await start(on([deny(`${object}.${key}:read`), deny(`${object}.${sibling}:read`), ...wide]));
			expect(await ask("look", object, key)).toEqual(await ask("look", object, sibling));
		}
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

describe.each(MODES)("a rule with a condition on a member that leads back ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	it("applies to a read made while the condition is met, and to no other", async () => {
		let met = false;
		const when = (target) => ({ ...deny(target), condition: () => met });
		api = await boot(on([when("x.conn.self:read"), when("x.conn.other:read"), when("x.frozen.self:read")]), mode, runtime);
		const unmet = async () => {
			expect(await api.reader.same(S, C)).toBe(true);
			expect(await api.reader.get(`${S}.secret`)).toBe("s");
			expect(await api.reader.keys("x.frozen")).toBe("secret,open,other,self");
		};
		await unmet();
		met = true;
		expect(await api.reader.same(S, C)).toBe(false);
		expect(await api.reader.get(`${S}.secret`)).toBe(D);
		expect(await api.reader.get(`${O}.secret`)).toBe(D);
		expect(await api.reader.keys("x.frozen")).toBe(D);
		met = false;
		await unmet();
	});

	it("leaves a member read while it was unmet as the object itself, held to the rules of the object's own path", async () => {
		let met = false;
		const when = (target) => ({ ...deny(target), condition: () => met });
		api = await boot(on([when("x.conn.self:read")]), mode, runtime);
		await api.reader.hold(S);
		met = true;
		expect(await api.reader.heldRead("secret")).toBe("s");
		expect(await api.reader.get(`${S}.secret`)).toBe(D);
		await api.shutdown();
		met = false;
		api = await boot(on([when("x.conn.self:read"), when("x.conn.secret:read")]), mode, runtime);
		await api.reader.hold(S);
		expect(await api.reader.heldRead("secret")).toBe("s");
		met = true;
		expect(await api.reader.heldRead("secret")).toBe(D);
		expect(await api.reader.get(`${S}.secret`)).toBe(D);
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

describe("reads through the way round beside rules that answer alike at both paths", () => {
	it("answers a read beneath the way round with many such rules as it does with none of them", async () => {
		const NAMES = [
			"password",
			"token",
			"internal",
			"private",
			"secrets",
			"credentials",
			"apikey",
			"session",
			"billing",
			"audit",
			"hidden",
			"keys",
			"salt",
			"cert",
			"pin",
			"ssn"
		];
		const deny = (target) => ({ caller: "nobody.**", target, effect: "deny" });
		const api = await slothlet({
			base: resolve("api_tests/api_test_2180_way_round_rules/api"),
			mode: "eager",
			runtime: "async",
			silent: true,
			permissions: {
				mode: "on",
				policy: "allow",
				rules: [deny("things.b.small.self.f3:read"), ...NAMES.map((n) => deny(`**.${n}.**:read`))]
			}
		});
		try {
			await api.things;
			await api.reader;
			expect(await api.reader.read()).toBe(1);
		} finally {
			await api?.shutdown?.();
		}
	});

	it("finishes a read beneath the way round under rules that keep a rest alive at every name", async () => {
		// `things.b.small.self.**.<name>.**` keeps its `**` rests whatever name the search walks, so the states
		// multiply by the rules; the row is that the read finishes, and answers as it does with none of them.
		const NAMES = [
			"password",
			"token",
			"internal",
			"private",
			"secrets",
			"credentials",
			"apikey",
			"session",
			"billing",
			"audit",
			"hidden",
			"keys",
			"salt",
			"cert",
			"pin",
			"ssn"
		];
		const api = await slothlet({
			base: resolve("api_tests/api_test_2180_way_round_rules/api"),
			mode: "eager",
			runtime: "async",
			silent: true,
			permissions: {
				mode: "on",
				policy: "allow",
				rules: NAMES.map((name) => ({ caller: "nobody.**", target: `things.b.small.self.**.${name}.**:read`, effect: "deny" }))
			}
		});
		try {
			await api.things;
			await api.reader;
			expect(await api.reader.read()).toBe(1);
		} finally {
			await api?.shutdown?.();
		}
	});

	it("answers a read the rules allow and refuses one they deny, under rules that keep a rest alive", async () => {
		// The rules name the reader: they allow one name beneath the way round and deny the others. The reader is
		// handed the member's own view, where each read is decided by the real rules at both paths, so the allowed
		// one still answers and the denied ones are refused.
		const names = ["f0", "f1", "f2", "f3", "child", "f5", "f6", "f7", "f8", "f9", "f10", "f11", "f12", "f13", "f14", "f15"];
		const api = await slothlet({
			base: resolve("api_tests/api_test_2180_way_round_rules/api"),
			mode: "eager",
			runtime: "async",
			silent: true,
			permissions: {
				mode: "on",
				policy: "allow",
				rules: names.map((name) => ({
					caller: "reader.**",
					target: `things.b.small.self.**.${name}.**:read`,
					effect: name === "f1" || name === "f5" || name === "f6" || name === "f7" || name === "f8" ? "allow" : "deny"
				}))
			}
		});
		try {
			await api.things;
			await api.reader;
			expect(await api.reader.get("b.small.self.f1")).toBe(1);
			expect(await api.reader.get("b.small.self.f0")).toBe(D);
			expect(await api.reader.get("b.small.self.f2")).toBe(D);
			// A member the deny names is handed out as the member's own view, and what lies beneath it is refused.
			expect(await api.reader.childKind()).toBe("object");
			expect(await api.reader.childBeneath()).toBe(D);
		} finally {
			await api?.shutdown?.();
		}
	});

	it.each(["**.n#:read", "**.n#.**:read"])("finishes the first read beneath the way round with 150 rules %s", async (form) => {
		// Another caller's rules, so none refuses the reader anything. The bound is far above what the read takes and far
		// below what it takes when every rule is stepped again for every name walked from every state.
		const deny = (target) => ({ caller: "nobody.**", target, effect: "deny" });
		const rules = [deny("things.b.small.self.f3:read"), ...Array.from({ length: 150 }, (_, i) => deny(form.replace("#", i)))];
		const api = await slothlet({
			base: resolve("api_tests/api_test_2180_way_round_rules/api"),
			mode: "eager",
			runtime: "async",
			silent: true,
			permissions: { mode: "on", policy: "allow", rules }
		});
		try {
			await api.things;
			await api.reader;
			const from = performance.now();
			expect(await api.reader.read()).toBe(1);
			expect(performance.now() - from).toBeLessThan(2000);
		} finally {
			await api?.shutdown?.();
		}
	});
});

describe.each(MODES)("a ring and a frozen object read through the way round ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	/**
	 * Boot the rules fixture with its folders loaded.
	 * @param {object[]} rules - The rules.
	 * @param {string} [policy="allow"] - The policy.
	 * @returns {Promise<void>} Resolves once booted.
	 */
	async function start(rules, policy = "allow") {
		api = await slothlet({
			base: resolve("api_tests/api_test_2180_way_round_rules/api"),
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy, rules }
		});
		await api.things;
		await api.things.b;
		await api.reader;
	}

	const deny = (target, caller = "reader.**") => ({ caller, target: `things.b.${target}`, effect: "deny" });

	it.each(["b.small.self", "b.looped.self", "b.listed.list.0"])(
		"throws the circular TypeError for the JSON of the ring at %s",
		async (path) => {
			const ring = path.slice("b.".length);
			await start([deny(`${ring}.f0:read`)]);
			expect(await api.reader.json(path)).toBe("TypeError");
		}
	);

	it("builds the ring `toJSON` answers as a ring, with what is refused left out", async () => {
		await start([deny("looped.self.f0:read")]);
		expect(await api.reader.built("b.looped.self")).toEqual({ keys: "f1,self,list", ring: true });
	});

	it("keeps the object itself for a reader no rule names, under a deny policy and rules of another caller", async () => {
		const others = Array.from({ length: 16 }, (_, i) => ({ caller: "nobody.**", target: `**.n${i}.**:read`, effect: "deny" }));
		await start(
			[
				{ caller: "**", target: "**:call", effect: "allow" },
				{ caller: "reader.**", target: "things.**:read", effect: "allow" },
				deny("small.self.f3:read", "nobody.**"),
				...others
			],
			"deny"
		);
		expect(await api.reader.same("b.small.self", "b.small")).toBe(true);
	});

	it("refuses a member of a frozen object with a refused name deep beneath it", async () => {
		await start([deny("fz.self.child.kid.secret:read")]);
		expect(await api.reader.get("b.fz.self.child.kid.secret")).toBe(D);
		expect(await api.reader.get("b.fz.child.kid.secret")).toBe("s");
	});
});

describe.each(MODES)("reads through the way round once read gating is switched ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	/**
	 * Boot the rules fixture with its folders loaded, with a deny through the member and one through the frozen member.
	 * @param {boolean} gated - Whether reads are gated.
	 * @returns {Promise<void>} Resolves once booted.
	 */
	async function start(gated) {
		const rules = ["small.self.f1:read", "fz.self.child.kid.secret:read"].map((target) => ({
			caller: "reader.**",
			target: `things.b.${target}`,
			effect: "deny"
		}));
		api = await slothlet({
			base: resolve("api_tests/api_test_2180_way_round_rules/api"),
			mode,
			runtime,
			silent: true,
			permissions: { mode: "on", policy: "allow", gating: { read: gated }, rules }
		});
		await api.things;
		await api.things.b;
		await api.reader;
	}

	it("leaves the object itself and its frozen member once read gating is switched off", async () => {
		await start(true);
		expect(await api.reader.same("b.small.self", "b.small")).toBe(false);
		expect(await api.reader.get("b.fz.self.child.kid.secret")).toBe(D);
		api.slothlet.permissions.control.gating.read(false);
		expect(await api.reader.same("b.small.self", "b.small")).toBe(true);
		expect(await api.reader.get("b.fz.self.child.kid.secret")).toBe("s");
	});

	it("refuses through the member and the frozen member once read gating is switched on", async () => {
		await start(false);
		expect(await api.reader.get("b.small.self.f1")).toBe(1);
		expect(await api.reader.get("b.fz.self.child.kid.secret")).toBe("s");
		api.slothlet.permissions.control.gating.read(true);
		expect(await api.reader.get("b.small.self.f1")).toBe(D);
		expect(await api.reader.get("b.fz.self.child.kid.secret")).toBe(D);
	});
});

const RULED_CONTEXTS = MODES.flatMap((config) => ["outside", "full", "nested"].map((context) => ({ ...config, context })));

/** The deny on `secret` through each member that points back, at any depth. */
const PARENTS = (name) => ({ caller: "reader.**", target: `things.fam.${name}.**.parent.secret:read`, effect: "deny" });

/**
 * Boot the rules fixture and its folders.
 * @param {string} mode - The mode.
 * @param {string} runtime - The runtime.
 * @param {object[]} rules - The rules.
 * @returns {Promise<object>} The api.
 */
async function bootRules(mode, runtime, rules) {
	const api = await slothlet({
		base: resolve("api_tests/api_test_2180_way_round_rules/api"),
		mode,
		runtime,
		silent: true,
		permissions: { mode: "on", policy: "allow", rules }
	});
	await api.things;
	await api.things.fam;
	await api.things.vault;
	await api.reader;
	await api.free;
	await api.strict;
	return api;
}

/**
 * Run `fn` outside a run, in a full run, or in a full run inside a full run.
 * @param {object} api - The api.
 * @param {string} context - `outside`, `full` or `nested`.
 * @param {function(): Promise<*>} fn - What to run.
 * @returns {Promise<*>} What `fn` gave.
 */
function inContext(api, context, fn) {
	if (context === "outside") return fn();
	const scope = (inner) => api.slothlet.context.scope({ context: {}, isolation: "full", fn: inner });
	return context === "nested" ? scope(() => scope(fn)) : scope(fn);
}

/**
 * The object a shape of the fixture holds, without its members that point back.
 * @param {number} n - How many members point back.
 * @returns {object} The object, without `secret`.
 */
function plain(n) {
	const object = { pub: "p" };
	for (let i = 0; i < 6; i++) object[`n${i}`] = i;
	for (let i = 0; i < n; i++) object[`k${i}`] = { v: i };
	return object;
}

describe.each(RULED_CONTEXTS)("objects whose members point back to them ($mode, $runtime, $context)", ({ mode, runtime, context }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	/**
	 * Boot and run a row in this context.
	 * @param {object[]} rules - The rules.
	 * @param {function(): Promise<void>} fn - The row.
	 * @returns {Promise<void>} Resolves once run.
	 */
	async function row(rules, fn) {
		api = await bootRules(mode, runtime, rules);
		await inContext(api, context, fn);
	}

	const deny = (target, caller = "reader.**") => ({ caller, target: `things.fam.${target}`, effect: "deny" });
	const get = (path) => api.reader.get(`fam.${path}`);

	describe("large shapes", () => {
		it.each(["star16", "star40", "web4"])("throws the circular TypeError for the JSON of %s", async (name) => {
			await row([PARENTS(name)], async () => {
				expect(await api.reader.json(`fam.${name}.k0.parent`)).toBe("TypeError");
			});
		});

		it.each([
			["a member is set", () => api.reader.change("fam.twice.a", "v", 9), (a) => expect(a.v).toBe(9)],
			["a member is deleted", () => api.reader.change("fam.twice.a", "v"), (a) => expect(a.v).toBe(undefined)],
			["a member is added", () => api.reader.change("fam.twice.b.n", "z", 9), (_, b) => expect(b.n.z).toBe(9)],
			[
				"api.add mounts beneath one",
				() => api.slothlet.api.add("things.fam.twice.a.ext", resolve("api_tests/api_test_2180_way_round_rules/extra")),
				(a) => expect(a.ext).not.toBe(undefined)
			]
		])("shows in the JSON what a plain read shows at each of two paths to one instance, after %s", async (_, change, changed) => {
			await row([PARENTS("twice")], async () => {
				await change();
				const { json, read } = await api.reader.beside("fam.twice.k0.parent", ["a", "b"]);
				changed(...read);
				expect(json).toEqual(read);
			});
		});

		it("holds the way round to a rule added after a read no rule reached", async () => {
			await row([], async () => {
				expect(await get("star4.k0.parent.pub")).toBe("p");
				expect(await get("star4.k0.parent.secret")).toBe("s");
				api.slothlet.permissions.rules.add(deny("star4.k0.parent.secret:read"));
				expect(await get("star4.k0.parent.secret")).toBe(D);
				expect(await get("star4.secret")).toBe("s");
			});
		});

		it("meets no more than two views for each member of a star, walking it with a set of what it met", async () => {
			await row([PARENTS("star12")], async () => {
				const walked = await api.reader.walk("fam.star12.k0.parent");
				expect(walked.objects).toBeLessThanOrEqual(2 * 12 + 2);
				expect(walked.secrets).toBe(0);
			});
		});
	});

	it("prints under a replacer what plain JS prints for the object less what is refused", async () => {
		await row([PARENTS("star4")], async () => {
			expect(await api.reader.jsonWith("fam.star4.k0.parent", ["pub", "k0", "v"])).toBe('{"pub":"p","k0":{"v":0}}');
			expect(await api.reader.jsonWith("fam.star4.k0.parent", null)).toBe(JSON.stringify(plain(4)));
		});
	});

	it.each([
		["one first", ["n3", "n2"]],
		["the other first", ["n2", "n3"]]
	])("answers two denies on two ways back each for its own path, %s", async (_, order) => {
		await row([deny("star8.k0.parent.n2:read"), deny("star8.k1.parent.n3:read")], async () => {
			const expected = { n3: D, n2: 2 };
			expect(await get("star8.k0.parent.k5.v")).toBe(5);
			for (const name of order) expect(await get(`star8.k1.parent.k5.parent.${name}`)).toBe(expected[name]);
			expect(await get("star8.k0.parent.k5.parent.n2")).toBe(D);
			expect(await get("star8.k0.parent.k5.parent.n3")).toBe(3);
		});
	});

	it("refuses beneath a later way back what a rule on an earlier one names", async () => {
		await row([deny("star8.k3.parent.n3:read")], async () => {
			expect(await get("star8.k0.parent.k3.parent.k5.parent.n3")).toBe(D);
		});
	});

	it("refuses through a `**` in the middle of a target", async () => {
		await row([deny("star8.k0.**.n3:read")], async () => {
			expect(await get("star8.k0.parent.k1.parent.n3")).toBe(D);
			expect(await get("star8.k1.parent.n3")).toBe(3);
		});
	});

	it("holds an allow inside a deny, a lap counting at the earlier path", async () => {
		const allowed = { caller: "reader.**", target: "things.fam.star8.k0.parent.k1.**", effect: "allow" };
		await row([deny("star8.k0.parent.**"), allowed], async () => {
			expect(await get("star8.k0.parent.k1.v")).toBe(1);
			expect(await get("star8.k0.parent.k1.parent.n1")).toBe(D);
		});
	});

	it("leaves out of the JSON of a list what is refused of its member that holds it", async () => {
		await row([deny("lst.list.0.secret:read"), deny("lst.list.0.list:read")], async () => {
			expect(await api.reader.json("fam.lst.list")).toBe('[{"pub":"p"},{"z":1}]');
		});
	});

	it("holds a view kept from beneath a way back to every way it stands for, once a rule is added", async () => {
		await row([PARENTS("star8")], async () => {
			expect(await get("star8.k1.parent.k5.parent.pub")).toBe("p");
			await api.reader.keep("fam.star8.k0.parent.k5.parent");
			expect(await api.reader.keptGet("pub")).toBe("p");
			api.slothlet.permissions.rules.add(deny("star8.k0.parent.pub:read"));
			expect(await api.reader.keptGet("pub")).toBe(D);
			expect(await api.reader.keptGet("k2.parent.pub")).toBe(D);
			expect(await get("star8.k1.parent.k5.parent.pub")).toBe("p");
		});
	});

	it("refuses through a view kept, once a rule is added that names its own way", async () => {
		await row([PARENTS("star8")], async () => {
			await api.reader.keep("fam.star8.k0.parent");
			expect(await api.reader.keptGet("n1")).toBe(1);
			api.slothlet.permissions.rules.add(deny("star8.k0.parent.n1:read"));
			expect(await api.reader.keptGet("n1")).toBe(D);
		});
	});

	it("answers by the rules once a module is added beneath a way back", async () => {
		await row([PARENTS("star8")], async () => {
			expect(await get("star8.k0.parent.k5.parent.pub")).toBe("p");
			await api.slothlet.api.add("things.fam.star8.k1.parent.extra", resolve("api_tests/api_test_2180_way_round_rules/extra"));
			expect(await get("star8.k1.parent.k5.parent.pub")).toBe("p");
			expect(await get("star8.k1.parent.k5.parent.secret")).toBe(D);
			expect(await get("star8.k0.parent.k5.parent.secret")).toBe(D);
		});
	});

	it.each([
		["a module reads what the reader may not", [], "s"],
		[
			"the getter's own module may not read it",
			[{ caller: "things.**", target: "things.vault.box.secret:read", effect: "deny" }],
			undefined
		]
	])("runs a getter met in the walk as its module: %s", async (_, rules, peek) => {
		const reader = [deny("got.k0.parent.v:read"), { caller: "reader.**", target: "things.vault.box.secret:read", effect: "deny" }];
		await row([...reader, ...rules], async () => {
			expect(await api.reader.jsonWith("fam.got.k0.parent", null)).toBe(JSON.stringify({ peek, k0: {} }));
		});
	});

	it.each(["host", "free", "strict"])("gives a result made for the reader, whoever reads it first: %s", async (first) => {
		const rules = [PARENTS("star4"), deny("star4.**.pub:read", "strict.**")];
		api = await bootRules(mode, runtime, rules);
		const expected = JSON.stringify(plain(4));
		await inContext(api, context, async () => {
			await api.reader.make("fam.star4.k0.parent");
			if (first === "host") {
				const given = await api.reader.give();
				expect(given.k1.parent.secret).toBe(undefined);
				expect(given.k1.parent.pub).toBe("p");
			} else {
				expect(await api.reader.hand(first)).toBe("undefined p");
			}
			expect(await api.reader.seen()).toBe(expected);
		});
		expect((await api.reader.give()).k2.parent.secret).toBe(undefined);
		expect(await api.reader.hand("free")).toBe("undefined p");
		expect(await api.reader.seen()).toBe(expected);
	});
});

describe.each(MODES)("two ways back to one object in a nested run ($mode, $runtime)", ({ mode, runtime }) => {
	let api;

	afterEach(async () => {
		await api?.shutdown?.();
		api = null;
	});

	it("walks each way for itself in the JSON", async () => {
		const deny = (target) => ({ caller: "reader.**", target: `things.fam.two.k0.${target}:read`, effect: "deny" });
		api = await bootRules(mode, runtime, [deny("up.secret"), deny("parent.k0"), deny("up.k0")]);
		await inContext(api, "nested", async () => {
			expect(await api.reader.json("fam.two.k0")).toBe('{"v":0,"parent":{"secret":"s","pub":"p"},"up":{"pub":"p"}}');
		});
	});
});
